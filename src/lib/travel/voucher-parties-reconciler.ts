/**
 * voucher-parties-reconciler.ts — Motor Puro de Reconciliação e Enriquecimento
 * Bidirecional de Contratantes, Passageiros, Pagamentos, Recibo e CRM.
 *
 * Sem dependências de UI ou banco: utilizável no BFF (parseOperatorVoucherAI,
 * applyParsedVoucherToTrip, extractContractPackageFromOcrBatch) e no cliente
 * (revisão interativa com sincronização em tempo real).
 */

export type PartyEnrichmentSource =
  | "ocr"
  | "passenger"
  | "contractor"
  | "payment_split"
  | "receipt"
  | "client"
  | "document_text"
  | "crm";

export interface ReconcilableContractor {
  name: string;
  cpf?: string | null;
  rg?: string | null;
  birth_date?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  payment_share_cents?: number | null;
  payment_method?: string | null;
  is_also_passenger?: boolean | null;
  crm_customer_id?: string | null;
  enrichment_sources?: string[] | null;
  linked_passenger_names?: string[] | null;
}

export interface ReconcilablePassenger {
  name: string;
  document_type?: string | null;
  document?: string | null;
  cpf?: string | null;
  rg?: string | null;
  document_expiry?: string | null;
  birth_date?: string | null;
  nationality?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  seat?: string | null;
  ticket_number?: string | null;
  age?: number | null;
  age_category?: string | null;
  is_lead?: boolean;
  crm_customer_id?: string | null;
  enrichment_sources?: string[] | null;
}

export interface ReconcilablePaymentSplit {
  id?: string;
  payer_name: string;
  payer_document?: string | null;
  pax_group_label?: string | null;
  passenger_names?: string[] | null;
  financial_account_id?: string | null;
  payment_method: string;
  custody_holder: "agency" | "operator";
  amount_cents: number;
  installments_count?: number;
  due_date?: string | null;
  status: "pending" | "paid" | "billed" | "overdue" | "cancelled";
  boleto_barcode?: string | null;
  receipt_reference?: string | null;
  notes?: string | null;
}

export interface ReconcilableVoucherPayload {
  client_name?: string | null;
  client_whatsapp?: string | null;
  client_document?: string | null;
  client_email?: string | null;
  contractors?: ReconcilableContractor[] | null;
  passengers: ReconcilablePassenger[];
  financial_details?: {
    total_amount_cents?: number;
    payment_method?: string | null;
    payment_splits?: ReconcilablePaymentSplit[] | null;
    receipt?: {
      buyer_name?: string | null;
      buyer_email?: string | null;
      buyer_phone?: string | null;
      card_holder?: string | null;
      card_brand?: string | null;
      total_cents?: number | null;
    } | null;
  } | null;
}

export interface CrmPersonRecord {
  id?: string | null;
  full_name?: string | null;
  legal_name?: string | null;
  document?: string | null;
  rg?: string | null;
  birth_date?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  source?: "customers_crm" | "trip_passengers";
}

export interface ExcludedStoreIdentity {
  name?: string | null;
  cnpj?: string | null;
  email?: string | null;
  phone?: string | null;
}

export interface ReconcileVoucherPartiesOptions {
  rawText?: string | null;
  crmMatches?: CrmPersonRecord[] | null;
  excludedStore?: ExcludedStoreIdentity | null;
}

export interface ContractorCompletenessItem {
  index: number;
  name: string;
  isComplete: boolean;
  hasCpf: boolean;
  hasPhone: boolean;
  hasEmail: boolean;
  missingCoreFields: Array<"cpf" | "phone">;
  missingOptionalFields: Array<"email" | "rg" | "birth_date" | "address">;
  isAlsoPassenger: boolean;
  enrichmentSources: string[];
}

export interface VoucherPartiesCompletenessSummary {
  totalContractors: number;
  completeContractors: number;
  contractorsWithCpf: number;
  contractorsWithPhone: number;
  contractorsWithEmail: number;
  totalPassengers: number;
  passengersWithDocument: number;
  enrichedFromPassengersCount: number;
  enrichedFromCrmCount: number;
  enrichedFromTextCount: number;
  items: ContractorCompletenessItem[];
}

// ─── Constantes & Utilitários de Normalização ────────────────────────────────

const NAME_PARTICLES = new Set(["DE", "DA", "DO", "DOS", "DAS", "E", "Y", "DEL", "LA", "LAS", "LOS"]);
const NAME_TITLES = new Set(["SR", "SRA", "DR", "DRA", "MR", "MRS", "MS", "MISS", "MSTR", "CHD", "ADT", "INF", "PAX"]);

const GENERIC_NON_PERSON_PAYERS =
  /^(?:ag[eê]ncia|faturado|operadora|caixa|boleto|cr[eé]dito\s+operadora|empresa|pagador|cliente|titular|passageiro(?:\s+titular)?|n[ãa]o\s+informad[oa])$/i;

const GENERIC_OPERATOR_EMAIL_DOMAINS = new Set([
  "cvc.com.br",
  "orinter.com.br",
  "frtoperadora.com.br",
  "infotera.com.br",
  "trendoperadora.com.br",
  "azulviagens.com.br",
  "latam.com",
  "voegol.com.br",
  "decolar.com",
  "booking.com",
]);

const SENTINEL_DATES = new Set(["1900-01-01", "1970-01-01", "0001-01-01"]);

export function stripAccents(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function cleanDigits(value?: string | null): string {
  if (!value) return "";
  return String(value).replace(/\D+/g, "");
}

/**
 * Converte nomes de vouchers/GDS (ex: "DE LASARI/JOCIANE ANGELICA MRS", "1. João Silva")
 * em formato humano legível preservando acentos originais quando disponíveis.
 */
export function cleanDisplayPersonName(raw?: string | null): string {
  if (!raw) return "";
  let s = String(raw)
    .replace(/^\s*\d{1,2}\s*[.)\-–:]\s*/, "")
    .replace(/\s+/g, " ")
    .trim();

  // Formato GDS "SOBRENOME/NOME [MR|MRS|MS]"
  if (/^[A-Za-zÀ-ÿ\s]+\/[A-Za-zÀ-ÿ\s]+$/.test(s)) {
    const [surnamePart, firstPart] = s.split("/", 2).map((p) => p.trim());
    if (surnamePart && firstPart) {
      const cleanedFirstTokens = firstPart
        .split(/\s+/)
        .filter((tok) => !NAME_TITLES.has(stripAccents(tok).toUpperCase().replace(/\.$/, "")));
      const rebuiltFirst = cleanedFirstTokens.join(" ").trim();
      if (rebuiltFirst) {
        s = `${rebuiltFirst} ${surnamePart}`.trim();
      }
    }
  }

  // Remove honoríficos soltos no início ou fim
  const tokens = s.split(/\s+/).filter(Boolean);
  while (tokens.length > 1 && NAME_TITLES.has(stripAccents(tokens[0]).toUpperCase().replace(/\.$/, ""))) {
    tokens.shift();
  }
  while (
    tokens.length > 1 &&
    NAME_TITLES.has(stripAccents(tokens[tokens.length - 1]).toUpperCase().replace(/\.$/, ""))
  ) {
    tokens.pop();
  }

  return tokens.join(" ").trim();
}

export function normalizePersonName(raw?: string | null): string {
  const cleaned = cleanDisplayPersonName(raw);
  if (!cleaned) return "";
  return stripAccents(cleaned)
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getSignificantNameTokens(normalizedName: string): string[] {
  return normalizedName
    .split(" ")
    .filter((tok) => tok.length >= 2 && !NAME_PARTICLES.has(tok) && !NAME_TITLES.has(tok));
}

export function isValidCpfMod11(digits: string): boolean {
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(digits[i]) * (10 - i);
  }
  let check1 = (sum * 10) % 11;
  if (check1 === 10) check1 = 0;
  if (check1 !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(digits[i]) * (11 - i);
  }
  let check2 = (sum * 10) % 11;
  if (check2 === 10) check2 = 0;
  return check2 === Number(digits[10]);
}

export function isValidCnpjMod11(digits: string): boolean {
  if (digits.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(digits)) return false;

  const calc = (base: string, weights: number[]) => {
    const sum = base.split("").reduce((acc, d, idx) => acc + Number(d) * weights[idx], 0);
    const rem = sum % 11;
    return rem < 2 ? 0 : 11 - rem;
  };
  const d1 = calc(digits.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  if (d1 !== Number(digits[12])) return false;
  const d2 = calc(digits.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d2 === Number(digits[13]);
}

export function looksLikeAirlineEtk(raw?: string | null, ticketNumber?: string | null): boolean {
  const digits = cleanDigits(raw);
  if (!digits) return false;
  const etkDigits = cleanDigits(ticketNumber);
  if (etkDigits && digits === etkDigits) return true;
  // Bilhetes aéreos IATA (ETK) possuem exatamente 13 dígitos (ex: 9572315171486)
  if (digits.length === 13) return true;
  return false;
}

export function formatCpfCnpj(raw?: string | null, options?: { strictMod11?: boolean }): string | null {
  if (!raw) return null;
  const digits = cleanDigits(raw);
  if (digits.length === 11) {
    if (options?.strictMod11 && !isValidCpfMod11(digits)) return null;
    if (/^0{11}$/.test(digits)) return null;
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }
  if (digits.length === 14) {
    if (options?.strictMod11 && !isValidCnpjMod11(digits)) return null;
    if (/^0{14}$/.test(digits)) return null;
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
  }
  return null;
}

export function formatPhoneBr(raw?: string | null): string | null {
  if (!raw) return null;
  let digits = cleanDigits(raw);
  if (!digits) return null;
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
    digits = digits.slice(2);
  }
  if (digits.length === 11 && !/^(\d)\1{10}$/.test(digits)) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10 && !/^(\d)\1{9}$/.test(digits)) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  // Preserva telefone internacional válido se possuir prefixo + e >= 10 dígitos
  if (String(raw).trim().startsWith("+") && digits.length >= 10 && digits.length <= 15) {
    return String(raw).trim();
  }
  return null;
}

export function sanitizeEmail(raw?: string | null, excludedEmail?: string | null): string | null {
  if (!raw) return null;
  const clean = String(raw).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) return null;
  if (excludedEmail && clean === excludedEmail.trim().toLowerCase()) return null;
  const domain = clean.split("@")[1] || "";
  if (GENERIC_OPERATOR_EMAIL_DOMAINS.has(domain)) return null;
  if (clean.startsWith("noreply@") || clean.startsWith("nao-responda@") || clean.startsWith("no-reply@")) {
    return null;
  }
  return clean;
}

export function normalizeIsoDate(raw?: string | null, options?: { isBirthDate?: boolean }): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  let iso: string | null = null;

  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    iso = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  } else {
    const brMatch = trimmed.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
    if (brMatch) {
      iso = `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
    }
  }
  if (!iso || SENTINEL_DATES.has(iso)) return null;

  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  if (options?.isBirthDate) {
    const currentYear = new Date().getFullYear();
    if (year < 1905 || year > currentYear) return null;
  }
  return iso;
}

export function inferDocumentType(
  rawDoc?: string | null,
  declaredType?: string | null,
  ticketNumber?: string | null,
): { documentType: string | null; normalizedDoc: string | null; cpf: string | null; rg: string | null } {
  const trimmedDoc = String(rawDoc || "").trim();
  if (!trimmedDoc || looksLikeAirlineEtk(trimmedDoc, ticketNumber)) {
    return { documentType: declaredType || null, normalizedDoc: null, cpf: null, rg: null };
  }

  const lowerType = String(declaredType || "").trim().toLowerCase();
  const digits = cleanDigits(trimmedDoc);

  if (lowerType === "cpf" || (!lowerType && digits.length === 11 && isValidCpfMod11(digits))) {
    const formattedCpf = formatCpfCnpj(trimmedDoc, { strictMod11: false }) || trimmedDoc;
    return { documentType: "cpf", normalizedDoc: formattedCpf, cpf: formattedCpf, rg: null };
  }

  if (lowerType === "cnpj" || (!lowerType && digits.length === 14 && isValidCnpjMod11(digits))) {
    const formattedCnpj = formatCpfCnpj(trimmedDoc, { strictMod11: false }) || trimmedDoc;
    return { documentType: "cpf", normalizedDoc: formattedCnpj, cpf: formattedCnpj, rg: null };
  }

  if (lowerType === "rg") {
    return { documentType: "rg", normalizedDoc: trimmedDoc, cpf: null, rg: trimmedDoc };
  }

  if (lowerType === "passport" || lowerType === "passaporte" || /^[A-Z]{2}\d{6,7}$/i.test(trimmedDoc)) {
    return { documentType: "passport", normalizedDoc: trimmedDoc.toUpperCase(), cpf: null, rg: null };
  }

  if (lowerType === "cnh") {
    return { documentType: "cnh", normalizedDoc: trimmedDoc, cpf: null, rg: null };
  }

  return { documentType: lowerType || null, normalizedDoc: trimmedDoc, cpf: null, rg: null };
}

function addSource(sources: string[] | null | undefined, source: PartyEnrichmentSource): string[] {
  const set = new Set<string>(Array.isArray(sources) ? sources : []);
  set.add(source);
  return Array.from(set);
}

export function isNonPersonPayerName(name?: string | null, excludedStore?: ExcludedStoreIdentity | null): boolean {
  const clean = cleanDisplayPersonName(name);
  if (!clean || clean.length < 3) return true;
  if (GENERIC_NON_PERSON_PAYERS.test(clean)) return true;
  const norm = normalizePersonName(clean);
  if (norm.startsWith("AGENCIA ") || norm.includes("FATURADO") || norm.includes("OPERADORA")) return true;
  if (excludedStore?.name) {
    const storeNorm = normalizePersonName(excludedStore.name);
    if (storeNorm && storeNorm.length >= 4 && (norm === storeNorm || norm.includes(storeNorm))) {
      return true;
    }
  }
  return false;
}

export function isExcludedStoreEntity(
  name?: string | null,
  doc?: string | null,
  excludedStore?: ExcludedStoreIdentity | null,
): boolean {
  if (!excludedStore) return false;
  const storeCnpj = cleanDigits(excludedStore.cnpj);
  const docDigits = cleanDigits(doc);
  if (storeCnpj && docDigits && storeCnpj === docDigits) return true;
  if (excludedStore.name && name) {
    const storeNorm = normalizePersonName(excludedStore.name);
    const nameNorm = normalizePersonName(name);
    if (storeNorm && storeNorm.length >= 4 && nameNorm && (nameNorm === storeNorm || nameNorm.includes(storeNorm))) {
      return true;
    }
  }
  return false;
}

// ─── Pareamento Seguro de Pessoas (CPF exato -> Nome exato -> Tokens sem ambiguidade) ─

interface MatchCandidate {
  name?: string | null;
  cpf?: string | null;
  document?: string | null;
}

function getCandidateCpfDigits(candidate: MatchCandidate): string {
  const cpfDigits = cleanDigits(candidate.cpf);
  if (cpfDigits.length === 11 || cpfDigits.length === 14) return cpfDigits;
  const docDigits = cleanDigits(candidate.document);
  if (docDigits.length === 11 && isValidCpfMod11(docDigits)) return docDigits;
  if (docDigits.length === 14 && isValidCnpjMod11(docDigits)) return docDigits;
  return "";
}

function isTokenSubsetMatch(normA: string, normB: string): boolean {
  const tokensA = getSignificantNameTokens(normA);
  const tokensB = getSignificantNameTokens(normB);
  if (tokensA.length < 2 || tokensB.length < 2) return false;

  // Primeiro nome DEVE coincidir (evita parear cônjuges com mesmo sobrenome como "JOCIANE DE LASARI" vs "SANTO DE LASARI")
  if (tokensA[0] !== tokensB[0]) return false;

  // Todos os tokens significativos do nome mais curto devem estar contidos no mais longo
  // (evita parear "CARLOS EDUARDO SILVA" com "CARLOS HENRIQUE SILVA")
  const [shorter, longer] = tokensA.length <= tokensB.length ? [tokensA, tokensB] : [tokensB, tokensA];
  const longerSet = new Set(longer);
  return shorter.every((tok) => longerSet.has(tok));
}

export function findUniquePersonMatchIndex<T extends MatchCandidate>(
  target: MatchCandidate,
  pool: T[],
): number {
  if (!pool.length) return -1;

  // 1. Match por CPF/CNPJ exato
  const targetDoc = getCandidateCpfDigits(target);
  if (targetDoc) {
    const docMatches: number[] = [];
    for (let i = 0; i < pool.length; i++) {
      if (getCandidateCpfDigits(pool[i]) === targetDoc) {
        docMatches.push(i);
      }
    }
    if (docMatches.length === 1) return docMatches[0];
  }

  const targetNorm = normalizePersonName(target.name);
  if (!targetNorm) return -1;

  const hasConflictingDoc = (cand: T) => {
    if (!targetDoc) return false;
    const candDoc = getCandidateCpfDigits(cand);
    return Boolean(candDoc && candDoc !== targetDoc);
  };

  // 2. Match exato por nome normalizado (nunca parear se houver CPF conflitante)
  const exactMatches: number[] = [];
  for (let i = 0; i < pool.length; i++) {
    if (hasConflictingDoc(pool[i])) continue;
    if (normalizePersonName(pool[i].name) === targetNorm) {
      exactMatches.push(i);
    }
  }
  if (exactMatches.length === 1) return exactMatches[0];

  // 3. Match por subconjunto de tokens com mesmo primeiro nome — SOMENTE se único no pool e sem conflito de CPF
  const fuzzyMatches: number[] = [];
  for (let i = 0; i < pool.length; i++) {
    if (hasConflictingDoc(pool[i])) continue;
    const candNorm = normalizePersonName(pool[i].name);
    if (candNorm && isTokenSubsetMatch(targetNorm, candNorm)) {
      fuzzyMatches.push(i);
    }
  }
  if (fuzzyMatches.length === 1) return fuzzyMatches[0];

  return -1;
}

// ─── Colheita Determinística no Texto Extraído (Anti-Vazamento entre Pessoas) ─

export interface HarvestedPersonEvidence {
  cpf?: string | null;
  rg?: string | null;
  phone?: string | null;
  email?: string | null;
  birth_date?: string | null;
  address?: string | null;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildNameSearchPatterns(displayName: string): RegExp[] {
  const norm = normalizePersonName(displayName);
  if (!norm) return [];
  const patterns: RegExp[] = [];
  const fullEscaped = norm
    .split(" ")
    .map((tok) => escapeRegExp(tok))
    .join("[\\s,/-]+");
  patterns.push(new RegExp(fullEscaped, "gi"));

  // Também tenta formato GDS "SOBRENOME/NOME"
  const tokens = norm.split(" ").filter(Boolean);
  if (tokens.length >= 2) {
    const first = escapeRegExp(tokens[0]);
    const last = escapeRegExp(tokens[tokens.length - 1]);
    patterns.push(new RegExp(`${last}\\s*\\/\\s*${first}(?:\\s+[A-Z0-9]+)*`, "gi"));
  }
  return patterns;
}

/**
 * Extrai evidências de CPF, RG, Telefone, E-mail, Nascimento e Endereço da janela
 * textual imediatamente associada a cada nome, interrompendo a janela se o nome de
 * outra pessoa conhecida aparecer para nunca cruzar dados entre pessoas diferentes.
 */
export function harvestPersonEvidenceFromRawText(
  rawText: string | null | undefined,
  knownNames: string[],
  excludedStore?: ExcludedStoreIdentity | null,
): Map<string, HarvestedPersonEvidence> {
  const result = new Map<string, HarvestedPersonEvidence>();
  if (!rawText || rawText.trim().length < 10 || knownNames.length === 0) {
    return result;
  }

  const normalizedRaw = stripAccents(rawText);
  const storeCnpj = cleanDigits(excludedStore?.cnpj);
  const storePhone = cleanDigits(excludedStore?.phone);

  const uniqueNormNames = Array.from(new Set(knownNames.map((n) => normalizePersonName(n)).filter((n) => n.length >= 4)));

  // Mapeia posições de todos os nomes conhecidos para delimitar fronteiras entre blocos
  const allOccurrences: Array<{ normName: string; start: number; end: number }> = [];
  for (const normName of uniqueNormNames) {
    const patterns = buildNameSearchPatterns(normName);
    for (const rx of patterns) {
      let m: RegExpExecArray | null;
      while ((m = rx.exec(normalizedRaw)) !== null) {
        allOccurrences.push({
          normName,
          start: m.index,
          end: m.index + m[0].length,
        });
        if (allOccurrences.length > 500) break;
      }
    }
  }
  allOccurrences.sort((a, b) => a.start - b.start);

  for (const occ of allOccurrences) {
    // Limite superior da janela: no máximo 340 caracteres à frente, parando antes de OUTRO nome conhecido
    let windowEnd = Math.min(rawText.length, occ.end + 340);
    for (const other of allOccurrences) {
      if (other.start > occ.end && other.normName !== occ.normName) {
        windowEnd = Math.min(windowEnd, other.start);
        break;
      }
    }
    // Pequena janela para trás na mesma linha (ex: "CPF 061.645.859-17 - JOCIANE...")
    const lineStart = Math.max(0, rawText.lastIndexOf("\n", occ.start));
    let windowStart = Math.max(lineStart, occ.start - 80);
    for (let i = allOccurrences.length - 1; i >= 0; i--) {
      const prev = allOccurrences[i];
      if (prev.end <= occ.start && prev.normName !== occ.normName) {
        windowStart = Math.max(windowStart, prev.end);
        break;
      }
    }

    const slice = rawText.slice(windowStart, windowEnd);
    const current = result.get(occ.normName) || {};

    // 1. CPF (prioriza rotulado; senão CPF formatado com dígito verificador Mod-11 válido)
    if (!current.cpf) {
      const labeledCpf = slice.match(/\bCPF(?:\s*\/\s*CNPJ)?[:\s#-]*(\d{3}\.?\d{3}\.?\d{3}-?\d{2})\b/i);
      const formattedCpf = slice.match(/\b(\d{3}\.\d{3}\.\d{3}-\d{2})\b/);
      const candidateCpf = labeledCpf?.[1] || formattedCpf?.[1];
      if (candidateCpf) {
        const digits = cleanDigits(candidateCpf);
        if (digits !== storeCnpj && isValidCpfMod11(digits)) {
          current.cpf = formatCpfCnpj(digits, { strictMod11: true });
        }
      }
    }

    // 2. RG rotulado
    if (!current.rg) {
      const rgMatch = slice.match(/\bRG[:\s#-]*([0-9][0-9.\-/]{4,14}[0-9Xx]?)\b/i);
      if (rgMatch?.[1]) {
        const rgDigits = cleanDigits(rgMatch[1]);
        if (rgDigits.length >= 5 && rgDigits.length <= 12 && rgDigits !== cleanDigits(current.cpf)) {
          current.rg = rgMatch[1].trim();
        }
      }
    }

    // 3. Telefone / WhatsApp
    if (!current.phone) {
      const labeledPhone = slice.match(
        /\b(?:tel(?:efone)?|fone|cel(?:ular)?|whats(?:app)?|contato)[:\s.]*([+(]?\d[\d\s().-]{8,16}\d)/i,
      );
      const formattedPhone = slice.match(/(\(\d{2}\)\s*9?\d{4}-?\d{4})/);
      const candidatePhone = labeledPhone?.[1] || formattedPhone?.[1];
      if (candidatePhone) {
        const formatted = formatPhoneBr(candidatePhone);
        const phDigits = cleanDigits(formatted);
        if (formatted && phDigits && phDigits !== storePhone && phDigits !== cleanDigits(current.cpf)) {
          current.phone = formatted;
        }
      }
    }

    // 4. E-mail
    if (!current.email) {
      const emailMatch = slice.match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);
      if (emailMatch?.[1]) {
        const cleanEmail = sanitizeEmail(emailMatch[1], excludedStore?.email);
        if (cleanEmail) current.email = cleanEmail;
      }
    }

    // 5. Data de Nascimento rotulada
    if (!current.birth_date) {
      const birthMatch = slice.match(
        /\b(?:data\s+de\s+nasc(?:imento)?|nasc(?:imento)?|dt\.?\s*nasc\.?|dn|dob)[:\s.]*(\d{2}[/-]\d{2}[/-]\d{4}|\d{4}-\d{2}-\d{2})\b/i,
      );
      if (birthMatch?.[1]) {
        const isoBirth = normalizeIsoDate(birthMatch[1], { isBirthDate: true });
        if (isoBirth) current.birth_date = isoBirth;
      }
    }

    // 6. Endereço rotulado
    if (!current.address) {
      const addrMatch = slice.match(/\b(?:endere[çc]o|resid[eê]ncia)[:\s]+([^\n;|]{8,140})/i);
      if (addrMatch?.[1]) {
        const addr = addrMatch[1].trim();
        if (addr.length >= 8) current.address = addr;
      }
    }

    if (Object.values(current).some(Boolean)) {
      result.set(occ.normName, current);
    }
  }

  return result;
}

// ─── Motor Principal de Reconciliação de Vouchers ────────────────────────────

export function reconcileVoucherParties<T extends ReconcilableVoucherPayload>(
  input: T,
  options: ReconcileVoucherPartiesOptions = {},
): {
  reconciled: T;
  completeness: VoucherPartiesCompletenessSummary;
} {
  const excludedStore = options.excludedStore || null;
  const crmMatches = Array.isArray(options.crmMatches) ? options.crmMatches : [];

  // Deep clone defensivo das coleções editadas
  const rawPassengers: ReconcilablePassenger[] = Array.isArray(input.passengers)
    ? input.passengers.map((p) => ({ ...p }))
    : [];
  const rawContractors: ReconcilableContractor[] = Array.isArray(input.contractors)
    ? input.contractors.map((c) => ({ ...c }))
    : [];
  const rawSplits: ReconcilablePaymentSplit[] = Array.isArray(input.financial_details?.payment_splits)
    ? input.financial_details!.payment_splits!.map((s) => ({ ...s }))
    : [];
  const receipt = input.financial_details?.receipt ? { ...input.financial_details.receipt } : null;

  // PASSO 1: Normalizar e deduplicar passageiros
  const passengers: ReconcilablePassenger[] = [];
  for (const rawPax of rawPassengers) {
    const cleanName = cleanDisplayPersonName(rawPax.name);
    if (!cleanName || isExcludedStoreEntity(cleanName, rawPax.cpf || rawPax.document, excludedStore)) {
      continue;
    }

    const docInfo = inferDocumentType(rawPax.document, rawPax.document_type, rawPax.ticket_number);
    const explicitCpf = formatCpfCnpj(rawPax.cpf, { strictMod11: false }) || docInfo.cpf;
    const explicitRg = (rawPax.rg && String(rawPax.rg).trim()) || docInfo.rg;
    const normalizedPax: ReconcilablePassenger = {
      ...rawPax,
      name: cleanName,
      document_type: docInfo.documentType || (explicitCpf ? "cpf" : explicitRg ? "rg" : null),
      document: docInfo.normalizedDoc || explicitCpf || explicitRg || null,
      cpf: explicitCpf || null,
      rg: explicitRg || null,
      document_expiry: normalizeIsoDate(rawPax.document_expiry) || null,
      birth_date: normalizeIsoDate(rawPax.birth_date, { isBirthDate: true }) || null,
      phone: formatPhoneBr(rawPax.phone) || null,
      email: sanitizeEmail(rawPax.email, excludedStore?.email) || null,
      address: rawPax.address ? String(rawPax.address).trim() : null,
      enrichment_sources: addSource(rawPax.enrichment_sources, "ocr"),
    };

    const existingIdx = findUniquePersonMatchIndex(normalizedPax, passengers);
    if (existingIdx >= 0) {
      const prev = passengers[existingIdx];
      passengers[existingIdx] = {
        ...prev,
        name: prev.name.length >= normalizedPax.name.length ? prev.name : normalizedPax.name,
        document_type: prev.document_type || normalizedPax.document_type,
        document: prev.document || normalizedPax.document,
        cpf: prev.cpf || normalizedPax.cpf,
        rg: prev.rg || normalizedPax.rg,
        document_expiry: prev.document_expiry || normalizedPax.document_expiry,
        birth_date: prev.birth_date || normalizedPax.birth_date,
        phone: prev.phone || normalizedPax.phone,
        email: prev.email || normalizedPax.email,
        address: prev.address || normalizedPax.address,
        ticket_number: prev.ticket_number || normalizedPax.ticket_number,
        seat: prev.seat || normalizedPax.seat,
        age: prev.age ?? normalizedPax.age,
        age_category: prev.age_category || normalizedPax.age_category,
        is_lead: Boolean(prev.is_lead || normalizedPax.is_lead),
      };
    } else {
      passengers.push(normalizedPax);
    }
  }

  // PASSO 2: Normalizar e deduplicar contratantes existentes
  const contractors: ReconcilableContractor[] = [];
  const upsertContractor = (
    incoming: Partial<ReconcilableContractor> & { name: string },
    source: PartyEnrichmentSource,
  ) => {
    const cleanName = cleanDisplayPersonName(incoming.name);
    if (!cleanName || isNonPersonPayerName(cleanName, excludedStore)) return;
    if (isExcludedStoreEntity(cleanName, incoming.cpf, excludedStore)) return;

    const cleanCpf = formatCpfCnpj(incoming.cpf, { strictMod11: false });
    const cleanPhone = formatPhoneBr(incoming.phone);
    const cleanEmail = sanitizeEmail(incoming.email, excludedStore?.email);
    const cleanBirth = normalizeIsoDate(incoming.birth_date, { isBirthDate: true });
    const cleanRg = incoming.rg ? String(incoming.rg).trim() : null;
    const cleanAddr = incoming.address ? String(incoming.address).trim() : null;

    const existingIdx = findUniquePersonMatchIndex({ name: cleanName, cpf: cleanCpf }, contractors);
    if (existingIdx >= 0) {
      const prev = contractors[existingIdx];
      const changed =
        (!prev.cpf && Boolean(cleanCpf)) ||
        (!prev.rg && Boolean(cleanRg)) ||
        (!prev.birth_date && Boolean(cleanBirth)) ||
        (!prev.phone && Boolean(cleanPhone)) ||
        (!prev.email && Boolean(cleanEmail)) ||
        (!prev.address && Boolean(cleanAddr)) ||
        (!prev.payment_share_cents && Boolean(incoming.payment_share_cents)) ||
        (!prev.payment_method && Boolean(incoming.payment_method));

      contractors[existingIdx] = {
        ...prev,
        name: prev.name.length >= cleanName.length ? prev.name : cleanName,
        cpf: prev.cpf || cleanCpf || null,
        rg: prev.rg || cleanRg || null,
        birth_date: prev.birth_date || cleanBirth || null,
        phone: prev.phone || cleanPhone || null,
        email: prev.email || cleanEmail || null,
        address: prev.address || cleanAddr || null,
        payment_share_cents:
          prev.payment_share_cents && prev.payment_share_cents > 0
            ? prev.payment_share_cents
            : incoming.payment_share_cents || prev.payment_share_cents || null,
        payment_method: prev.payment_method || incoming.payment_method || null,
        linked_passenger_names: Array.from(
          new Set([...(prev.linked_passenger_names || []), ...(incoming.linked_passenger_names || [])].filter(Boolean)),
        ),
        enrichment_sources: changed ? addSource(prev.enrichment_sources, source) : prev.enrichment_sources || ["ocr"],
      };
    } else {
      contractors.push({
        name: cleanName,
        cpf: cleanCpf || null,
        rg: cleanRg || null,
        birth_date: cleanBirth || null,
        phone: cleanPhone || null,
        email: cleanEmail || null,
        address: cleanAddr || null,
        payment_share_cents: incoming.payment_share_cents ?? null,
        payment_method: incoming.payment_method || null,
        is_also_passenger: false,
        crm_customer_id: incoming.crm_customer_id || null,
        linked_passenger_names: incoming.linked_passenger_names || [],
        enrichment_sources: addSource(incoming.enrichment_sources, source),
      });
    }
  };

  for (const rawC of rawContractors) {
    if (!rawC?.name) continue;
    upsertContractor(rawC, "ocr");
  }

  // PASSO 3: Consolidar dados de payment_splits[], financial_details.receipt e client_*
  const shareSumByContractorIdx = new Map<number, number>();
  const methodsByContractorIdx = new Map<number, Set<string>>();

  for (const sp of rawSplits) {
    if (!sp?.payer_name) continue;
    if (isNonPersonPayerName(sp.payer_name, excludedStore)) continue;
    upsertContractor(
      {
        name: sp.payer_name,
        cpf: sp.payer_document,
        payment_method: sp.payment_method,
        linked_passenger_names: Array.isArray(sp.passenger_names) ? sp.passenger_names : undefined,
      },
      "payment_split",
    );
    const cIdx = findUniquePersonMatchIndex({ name: sp.payer_name, cpf: sp.payer_document }, contractors);
    if (cIdx >= 0) {
      if (sp.amount_cents && sp.amount_cents > 0) {
        shareSumByContractorIdx.set(cIdx, (shareSumByContractorIdx.get(cIdx) || 0) + Math.round(sp.amount_cents));
      }
      if (sp.payment_method) {
        const set = methodsByContractorIdx.get(cIdx) || new Set<string>();
        set.add(sp.payment_method);
        methodsByContractorIdx.set(cIdx, set);
      }
    }
  }

  for (const [cIdx, totalShare] of shareSumByContractorIdx.entries()) {
    if (!contractors[cIdx].payment_share_cents || contractors[cIdx].payment_share_cents! <= 0) {
      contractors[cIdx].payment_share_cents = totalShare;
      contractors[cIdx].enrichment_sources = addSource(contractors[cIdx].enrichment_sources, "payment_split");
    }
    const methods = methodsByContractorIdx.get(cIdx);
    if (!contractors[cIdx].payment_method && methods && methods.size > 0) {
      contractors[cIdx].payment_method = Array.from(methods).join(" + ");
    }
  }

  if (receipt) {
    const receiptName = cleanDisplayPersonName(receipt.buyer_name || receipt.card_holder);
    if (receiptName && !isNonPersonPayerName(receiptName, excludedStore)) {
      const idx = findUniquePersonMatchIndex({ name: receiptName }, contractors);
      if (idx >= 0) {
        upsertContractor(
          {
            name: receiptName,
            phone: receipt.buyer_phone,
            email: receipt.buyer_email,
            payment_share_cents: receipt.total_cents ?? undefined,
          },
          "receipt",
        );
      } else if (contractors.length === 0) {
        upsertContractor(
          {
            name: receiptName,
            phone: receipt.buyer_phone,
            email: receipt.buyer_email,
            payment_share_cents: receipt.total_cents ?? undefined,
          },
          "receipt",
        );
      }
    }
  }

  const rootClientName = cleanDisplayPersonName(input.client_name);
  const rootClientCpf = formatCpfCnpj(input.client_document, { strictMod11: false });
  const rootClientPhone = formatPhoneBr(input.client_whatsapp);
  const rootClientEmail = sanitizeEmail(input.client_email || receipt?.buyer_email, excludedStore?.email);

  if (rootClientName && !isNonPersonPayerName(rootClientName, excludedStore)) {
    const cIdx = findUniquePersonMatchIndex({ name: rootClientName, cpf: rootClientCpf }, contractors);
    if (cIdx >= 0) {
      upsertContractor(
        {
          name: rootClientName,
          cpf: rootClientCpf,
          phone: rootClientPhone,
          email: rootClientEmail,
        },
        "client",
      );
    }
  }

  // PASSO 4: Cruzamento Bidirecional Contratante ⇄ Passageiro
  let enrichedFromPassengersCount = 0;

  for (let cIdx = 0; cIdx < contractors.length; cIdx++) {
    const contractor = contractors[cIdx];
    const pIdx = findUniquePersonMatchIndex(contractor, passengers);
    if (pIdx < 0) continue;

    const pax = passengers[pIdx];
    contractor.is_also_passenger = true;

    const paxCpf =
      formatCpfCnpj(pax.cpf, { strictMod11: false }) ||
      (pax.document_type === "cpf" ? formatCpfCnpj(pax.document, { strictMod11: false }) : null) ||
      formatCpfCnpj(pax.document, { strictMod11: true });
    const paxRg = pax.rg || (pax.document_type === "rg" ? pax.document : null);

    let enrichedThisContractor = false;
    if (!contractor.cpf && paxCpf) {
      contractor.cpf = paxCpf;
      enrichedThisContractor = true;
    }
    if (!contractor.rg && paxRg) {
      contractor.rg = paxRg;
      enrichedThisContractor = true;
    }
    if (!contractor.birth_date && pax.birth_date) {
      contractor.birth_date = pax.birth_date;
      enrichedThisContractor = true;
    }
    if (!contractor.phone && pax.phone) {
      contractor.phone = pax.phone;
      enrichedThisContractor = true;
    }
    if (!contractor.email && pax.email) {
      contractor.email = pax.email;
      enrichedThisContractor = true;
    }
    if (!contractor.address && pax.address) {
      contractor.address = pax.address;
      enrichedThisContractor = true;
    }
    if (enrichedThisContractor) {
      contractor.enrichment_sources = addSource(contractor.enrichment_sources, "passenger");
      enrichedFromPassengersCount += 1;
    }

    // Direção reversa: Passageiro ← Contratante
    let enrichedThisPax = false;
    if (!pax.cpf && contractor.cpf) {
      pax.cpf = contractor.cpf;
      enrichedThisPax = true;
    }
    if (!pax.document && contractor.cpf) {
      pax.document = contractor.cpf;
      pax.document_type = pax.document_type || "cpf";
      enrichedThisPax = true;
    } else if (!pax.document && contractor.rg) {
      pax.document = contractor.rg;
      pax.document_type = pax.document_type || "rg";
      enrichedThisPax = true;
    }
    if (!pax.rg && contractor.rg) {
      pax.rg = contractor.rg;
      enrichedThisPax = true;
    }
    if (!pax.birth_date && contractor.birth_date) {
      pax.birth_date = contractor.birth_date;
      enrichedThisPax = true;
    }
    if (!pax.phone && contractor.phone) {
      pax.phone = contractor.phone;
      enrichedThisPax = true;
    }
    if (!pax.email && contractor.email) {
      pax.email = contractor.email;
      enrichedThisPax = true;
    }
    if (!pax.address && contractor.address) {
      pax.address = contractor.address;
      enrichedThisPax = true;
    }
    if (enrichedThisPax) {
      pax.enrichment_sources = addSource(pax.enrichment_sources, "contractor");
    }
  }

  // PASSO 5: Colheita Determinística no Texto Extraído (para lacunas remanescentes)
  let enrichedFromTextCount = 0;
  if (options.rawText && options.rawText.trim().length >= 10) {
    const allNames = [...contractors.map((c) => c.name), ...passengers.map((p) => p.name)];
    const evidenceMap = harvestPersonEvidenceFromRawText(options.rawText, allNames, excludedStore);

    for (const contractor of contractors) {
      const ev = evidenceMap.get(normalizePersonName(contractor.name));
      if (!ev) continue;
      let changed = false;
      if (!contractor.cpf && ev.cpf) {
        contractor.cpf = ev.cpf;
        changed = true;
      }
      if (!contractor.rg && ev.rg) {
        contractor.rg = ev.rg;
        changed = true;
      }
      if (!contractor.phone && ev.phone) {
        contractor.phone = ev.phone;
        changed = true;
      }
      if (!contractor.email && ev.email) {
        contractor.email = ev.email;
        changed = true;
      }
      if (!contractor.birth_date && ev.birth_date) {
        contractor.birth_date = ev.birth_date;
        changed = true;
      }
      if (!contractor.address && ev.address) {
        contractor.address = ev.address;
        changed = true;
      }
      if (changed) {
        contractor.enrichment_sources = addSource(contractor.enrichment_sources, "document_text");
        enrichedFromTextCount += 1;
      }
    }

    for (const pax of passengers) {
      const ev = evidenceMap.get(normalizePersonName(pax.name));
      if (!ev) continue;
      let changed = false;
      if (!pax.cpf && ev.cpf) {
        pax.cpf = ev.cpf;
        changed = true;
      }
      if (!pax.document && ev.cpf) {
        pax.document = ev.cpf;
        pax.document_type = pax.document_type || "cpf";
        changed = true;
      }
      if (!pax.rg && ev.rg) {
        pax.rg = ev.rg;
        changed = true;
      }
      if (!pax.phone && ev.phone) {
        pax.phone = ev.phone;
        changed = true;
      }
      if (!pax.email && ev.email) {
        pax.email = ev.email;
        changed = true;
      }
      if (!pax.birth_date && ev.birth_date) {
        pax.birth_date = ev.birth_date;
        changed = true;
      }
      if (!pax.address && ev.address) {
        pax.address = ev.address;
        changed = true;
      }
      if (changed) {
        pax.enrichment_sources = addSource(pax.enrichment_sources, "document_text");
      }
    }
  }

  // PASSO 6: Enriquecimento Tenant-Scoped via CRM / Passageiros Históricos (Fill-Missing-Only)
  let enrichedFromCrmCount = 0;
  if (crmMatches.length > 0) {
    const normalizedCrmPool = crmMatches
      .map((r) => ({
        ...r,
        name: cleanDisplayPersonName(r.full_name || r.legal_name),
        cpf: formatCpfCnpj(r.document, { strictMod11: false }),
        phone: formatPhoneBr(r.phone),
        email: sanitizeEmail(r.email, excludedStore?.email),
        birth_date: normalizeIsoDate(r.birth_date, { isBirthDate: true }),
        rg: r.rg ? String(r.rg).trim() : null,
        address:
          [r.address, [r.city, r.state].filter(Boolean).join(" - ")].filter(Boolean).join(", ").trim() || null,
      }))
      .filter((r) => r.name.length >= 3);

    for (const contractor of contractors) {
      const crmIdx = findUniquePersonMatchIndex(contractor, normalizedCrmPool);
      if (crmIdx < 0) continue;
      const crm = normalizedCrmPool[crmIdx];
      let changed = false;

      if (!contractor.cpf && crm.cpf) {
        contractor.cpf = crm.cpf;
        changed = true;
      }
      if (!contractor.rg && crm.rg) {
        contractor.rg = crm.rg;
        changed = true;
      }
      if (!contractor.birth_date && crm.birth_date) {
        contractor.birth_date = crm.birth_date;
        changed = true;
      }
      if (!contractor.phone && crm.phone) {
        contractor.phone = crm.phone;
        changed = true;
      }
      if (!contractor.email && crm.email) {
        contractor.email = crm.email;
        changed = true;
      }
      if (!contractor.address && crm.address) {
        contractor.address = crm.address;
        changed = true;
      }
      if (crm.id && !contractor.crm_customer_id && crm.source === "customers_crm") {
        contractor.crm_customer_id = crm.id;
      }
      if (changed) {
        contractor.enrichment_sources = addSource(contractor.enrichment_sources, "crm");
        enrichedFromCrmCount += 1;
      }
    }

    for (const pax of passengers) {
      const crmIdx = findUniquePersonMatchIndex(pax, normalizedCrmPool);
      if (crmIdx < 0) continue;
      const crm = normalizedCrmPool[crmIdx];
      let changed = false;

      if (!pax.cpf && crm.cpf) {
        pax.cpf = crm.cpf;
        changed = true;
      }
      if (!pax.document && crm.cpf) {
        pax.document = crm.cpf;
        pax.document_type = pax.document_type || "cpf";
        changed = true;
      }
      if (!pax.rg && crm.rg) {
        pax.rg = crm.rg;
        changed = true;
      }
      if (!pax.birth_date && crm.birth_date) {
        pax.birth_date = crm.birth_date;
        changed = true;
      }
      if (!pax.phone && crm.phone) {
        pax.phone = crm.phone;
        changed = true;
      }
      if (!pax.email && crm.email) {
        pax.email = crm.email;
        changed = true;
      }
      if (!pax.address && crm.address) {
        pax.address = crm.address;
        changed = true;
      }
      if (crm.id && !pax.crm_customer_id && crm.source === "customers_crm") {
        pax.crm_customer_id = crm.id;
      }
      if (changed) {
        pax.enrichment_sources = addSource(pax.enrichment_sources, "crm");
      }
    }
  }

  // PASSO 7: Re-sincronizar Contratante ⇄ Passageiro após CRM/Texto e retroalimentar splits + client_*
  for (const contractor of contractors) {
    const pIdx = findUniquePersonMatchIndex(contractor, passengers);
    if (pIdx < 0) continue;
    const pax = passengers[pIdx];
    contractor.is_also_passenger = true;

    if (!contractor.cpf && pax.cpf) contractor.cpf = pax.cpf;
    if (!contractor.rg && pax.rg) contractor.rg = pax.rg;
    if (!contractor.birth_date && pax.birth_date) contractor.birth_date = pax.birth_date;
    if (!contractor.phone && pax.phone) contractor.phone = pax.phone;
    if (!contractor.email && pax.email) contractor.email = pax.email;
    if (!contractor.address && pax.address) contractor.address = pax.address;

    if (!pax.cpf && contractor.cpf) pax.cpf = contractor.cpf;
    if (!pax.document && contractor.cpf) {
      pax.document = contractor.cpf;
      pax.document_type = pax.document_type || "cpf";
    }
    if (!pax.birth_date && contractor.birth_date) pax.birth_date = contractor.birth_date;
    if (!pax.phone && contractor.phone) pax.phone = contractor.phone;
    if (!pax.email && contractor.email) pax.email = contractor.email;
  }

  const enrichedSplits = rawSplits.map((sp) => {
    if (sp.payer_document && formatCpfCnpj(sp.payer_document)) {
      return { ...sp, payer_document: formatCpfCnpj(sp.payer_document) };
    }
    const cIdx = findUniquePersonMatchIndex({ name: sp.payer_name, cpf: sp.payer_document }, contractors);
    if (cIdx >= 0 && contractors[cIdx].cpf) {
      return { ...sp, payer_document: contractors[cIdx].cpf };
    }
    const pIdx = findUniquePersonMatchIndex({ name: sp.payer_name, cpf: sp.payer_document }, passengers);
    if (pIdx >= 0 && passengers[pIdx].cpf) {
      return { ...sp, payer_document: passengers[pIdx].cpf };
    }
    return sp;
  });

  const leadPassenger = passengers.find((p) => p.is_lead) || passengers[0] || null;
  const primaryContractor = contractors[0] || null;

  const finalClientName =
    rootClientName || primaryContractor?.name || leadPassenger?.name || null;
  const finalClientDocument =
    rootClientCpf || primaryContractor?.cpf || leadPassenger?.cpf || leadPassenger?.document || null;
  const finalClientWhatsapp =
    rootClientPhone || primaryContractor?.phone || leadPassenger?.phone || null;
  const finalClientEmail =
    rootClientEmail || primaryContractor?.email || leadPassenger?.email || null;

  // PASSO 8: Hidratação Integral de Datas, Destino, Localizador, Passageiros, Financeiro, Regras e CMS (includes/excludes)
  const rawFlights = Array.isArray((input as any).flights) ? ((input as any).flights as any[]).map((f) => ({ ...f })) : [];
  const rawHotels = Array.isArray((input as any).hotels) ? ((input as any).hotels as any[]).map((h) => ({ ...h })) : [];
  const rawTransfers = Array.isArray((input as any).transfers) ? ((input as any).transfers as any[]).map((t) => ({ ...t })) : [];
  const rawTours = Array.isArray((input as any).tours) ? ((input as any).tours as any[]).map((t) => ({ ...t })) : [];
  const rawItinerary = Array.isArray((input as any).itinerary_days) ? ((input as any).itinerary_days as any[]) : [];

  // Normalizar datas de voos e hotéis + calcular noites quando ausente
  const collectedIsoDates: string[] = [];
  for (const f of rawFlights) {
    const iso = normalizeIsoDate(f.date);
    if (iso) {
      f.date = iso;
      collectedIsoDates.push(iso);
    }
  }
  for (const h of rawHotels) {
    const cin = normalizeIsoDate(h.checkin);
    const cout = normalizeIsoDate(h.checkout);
    if (cin) {
      h.checkin = cin;
      collectedIsoDates.push(cin);
    }
    if (cout) {
      h.checkout = cout;
      collectedIsoDates.push(cout);
    }
    if (cin && cout && (!h.nights || Number(h.nights) <= 0)) {
      const diff = Math.round(
        (new Date(`${cout}T00:00:00Z`).getTime() - new Date(`${cin}T00:00:00Z`).getTime()) /
          86_400_000,
      );
      if (diff > 0 && diff <= 120) h.nights = diff;
    }
  }
  for (const t of [...rawTransfers, ...rawTours, ...rawItinerary]) {
    const iso = normalizeIsoDate(t?.date);
    if (iso) collectedIsoDates.push(iso);
  }
  collectedIsoDates.sort();

  const startDate =
    normalizeIsoDate((input as any).travel_start_date) ||
    collectedIsoDates[0] ||
    null;
  const endDate =
    normalizeIsoDate((input as any).travel_end_date) ||
    (collectedIsoDates.length > 0 ? collectedIsoDates[collectedIsoDates.length - 1] : null) ||
    startDate;

  // Idade e categoria etária derivadas da data de nascimento + garantia de titular (is_lead)
  const refDateForAge = startDate ? new Date(`${startDate}T00:00:00Z`) : new Date();
  let hasLead = passengers.some((p) => Boolean(p.is_lead));
  for (const pax of passengers) {
    if (pax.birth_date && (pax.age == null || pax.age < 0)) {
      const dob = new Date(`${pax.birth_date}T00:00:00Z`);
      if (!Number.isNaN(dob.getTime())) {
        let age = refDateForAge.getUTCFullYear() - dob.getUTCFullYear();
        const mDiff = refDateForAge.getUTCMonth() - dob.getUTCMonth();
        if (mDiff < 0 || (mDiff === 0 && refDateForAge.getUTCDate() < dob.getUTCDate())) {
          age -= 1;
        }
        if (age >= 0 && age <= 120) {
          pax.age = age;
        }
      }
    }
    if (!pax.age_category && typeof pax.age === "number") {
      pax.age_category = pax.age < 2 ? "Infantil" : pax.age < 12 ? "Criança" : "Adulto";
    }
  }
  if (!hasLead && passengers.length > 0) {
    const leadMatchIdx = finalClientName
      ? findUniquePersonMatchIndex({ name: finalClientName, cpf: finalClientDocument }, passengers)
      : -1;
    const chosenIdx = leadMatchIdx >= 0 ? leadMatchIdx : 0;
    passengers[chosenIdx].is_lead = true;
    hasLead = true;
  }

  // Destino, título e localizador geral
  const rawDest = String((input as any).destination_city || "").trim();
  const isPlaceholderDest =
    !rawDest || /^(?:destino\s+a\s+definir|a\s+definir|n[ãa]o\s+informad[oa])$/i.test(rawDest);
  const derivedDest = !isPlaceholderDest
    ? rawDest
    : String(rawHotels[0]?.city || rawFlights[0]?.destination || rawTours[0]?.location || "").trim() || rawDest;

  const rawTitle = String((input as any).trip_title || "").trim();
  const derivedTitle =
    rawTitle || (derivedDest ? `Viagem para ${derivedDest}` : "");

  const rawLocator = String((input as any).general_locator || "").trim();
  const derivedLocator =
    rawLocator ||
    String(
      rawFlights[0]?.locator ||
        rawFlights[0]?.gds_locator ||
        rawFlights[0]?.airline_locator ||
        rawHotels[0]?.confirmation ||
        rawTransfers[0]?.confirmation ||
        "",
    ).trim();

  // Hidratação Financeira integral
  const prevFin: Record<string, any> =
    input.financial_details && typeof input.financial_details === "object"
      ? { ...input.financial_details }
      : {};
  const splitsSum = enrichedSplits.reduce((acc, s) => acc + Math.max(0, Number(s.amount_cents || 0)), 0);
  const installmentsArr = Array.isArray(prevFin.installments) ? prevFin.installments : [];
  const installmentsSum = installmentsArr.reduce((acc: number, it: any) => acc + Math.max(0, Number(it?.amount_cents || 0)), 0);
  const composedFareSum =
    Math.max(0, Number(prevFin.fare_cents || 0)) +
    Math.max(0, Number(prevFin.taxes_cents || 0)) +
    Math.max(0, Number(prevFin.fees_cents || 0));
  const receiptTotal = Math.max(0, Number(receipt?.total_cents || 0));

  const derivedTotalCents =
    Math.max(0, Number(prevFin.total_amount_cents || 0)) ||
    receiptTotal ||
    splitsSum ||
    composedFareSum ||
    installmentsSum ||
    0;

  const maxSplitInstallments = enrichedSplits.reduce(
    (max, s) => Math.max(max, Number(s.installments_count || 1)),
    1,
  );
  const derivedInstallmentsCount =
    Math.max(0, Number(prevFin.installments_count || 0)) ||
    Math.max(0, Number((receipt as any)?.installments_count || 0)) ||
    (installmentsArr.length > 0 ? installmentsArr.length : 0) ||
    maxSplitInstallments ||
    1;

  const derivedPaymentMethod =
    String(prevFin.payment_method || "").trim() ||
    (enrichedSplits.length > 0
      ? Array.from(new Set(enrichedSplits.map((s) => s.payment_method).filter(Boolean))).join(" + ")
      : receipt?.card_brand
        ? `${receipt.card_brand}${derivedInstallmentsCount > 1 ? ` ${derivedInstallmentsCount}x` : ""}`
        : null);

  const derivedReceiptInfo =
    String(prevFin.receipt_info || "").trim() ||
    (receipt
      ? [
          (receipt as any).receipt_number ? `Recibo ${(receipt as any).receipt_number}` : null,
          receipt.card_brand ? `${receipt.card_brand} ${(receipt as any).card_masked || ""}`.trim() : null,
          (receipt as any).authorization_code ? `Aut. ${(receipt as any).authorization_code}` : null,
        ]
          .filter(Boolean)
          .join(" · ") || null
      : null);

  // Hidratação de Regras Tarifárias (deadline, bagagem e resumo consolidado)
  const prevRules: Record<string, any> =
    (input as any).tariff_rules && typeof (input as any).tariff_rules === "object"
      ? { ...(input as any).tariff_rules }
      : {};
  const penaltyTiers = Array.isArray(prevRules.penalty_tiers) ? prevRules.penalty_tiers : [];
  if (!prevRules.cancellation_deadline && penaltyTiers.length > 0) {
    const freeTier = penaltyTiers.find((t: any) => t?.penalty_type === "free" && t?.ends_at);
    const firstPenaltyTier = penaltyTiers.find((t: any) => t?.starts_at);
    const candidateDeadline = normalizeIsoDate(freeTier?.ends_at || firstPenaltyTier?.starts_at);
    if (candidateDeadline) prevRules.cancellation_deadline = candidateDeadline;
  }
  if (!prevRules.baggage_rules && rawFlights.length > 0) {
    const bagEntries = Array.from(
      new Set(rawFlights.map((f) => String(f.baggage || "").trim()).filter(Boolean)),
    );
    if (bagEntries.length > 0) {
      prevRules.baggage_rules = bagEntries.join(" | ");
    }
  }
  if (!prevRules.cancellation_penalty) {
    const parts = [
      prevRules.hotel_policies ? `Hotel: ${String(prevRules.hotel_policies).slice(0, 220)}` : null,
      prevRules.air_policies ? `Aéreo: ${String(prevRules.air_policies).slice(0, 220)}` : null,
      prevRules.general_operator_policies
        ? `Operadora: ${String(prevRules.general_operator_policies).slice(0, 220)}`
        : null,
    ].filter(Boolean);
    if (parts.length > 0) {
      prevRules.cancellation_penalty = parts.join(" | ");
    }
  }

  // Derivação canônica de Inclusões e Exclusões para Portal/CMS/Voucher
  const derivedIncludes: string[] = Array.isArray((input as any).includes)
    ? [...((input as any).includes as string[])]
    : [];
  const derivedExcludes: string[] = Array.isArray((input as any).excludes)
    ? [...((input as any).excludes as string[])]
    : [];

  if (derivedIncludes.length === 0) {
    if (rawFlights.length > 0) {
      const airLabel = rawFlights[0]?.airline ? ` (${rawFlights[0].airline})` : "";
      derivedIncludes.push(`Passagem aérea${airLabel}`);
      if (prevRules.baggage_rules && !/sem\s+bagagem|0x/i.test(prevRules.baggage_rules)) {
        derivedIncludes.push(`Bagagem: ${prevRules.baggage_rules}`);
      }
    }
    for (const h of rawHotels) {
      if (!h.name) continue;
      const nightsLabel = h.nights ? ` — ${h.nights} noite(s)` : "";
      const mealLabel = h.meal_plan ? ` (${h.meal_plan})` : "";
      derivedIncludes.push(`Hospedagem: ${h.name}${nightsLabel}${mealLabel}`);
    }
    if (rawTransfers.length > 0) {
      derivedIncludes.push(`Traslados terrestres (${rawTransfers.length} trecho(s))`);
    }
    for (const t of rawTours) {
      if (t.title) derivedIncludes.push(`Passeio: ${t.title}`);
    }
    if ((input as any).insurance?.provider) {
      derivedIncludes.push(`Seguro Viagem (${(input as any).insurance.provider})`);
    }
  }
  if (derivedExcludes.length === 0) {
    if (prevRules.baggage_rules && /sem\s+bagagem|0x/i.test(prevRules.baggage_rules)) {
      derivedExcludes.push("Bagagem despachada (tarifa sem franquia despachada)");
    }
    if (!(input as any).insurance?.provider) {
      derivedExcludes.push("Seguro viagem não listado neste voucher");
    }
    derivedExcludes.push("Despesas pessoais, gorjetas e passeios opcionais não descritos");
  }

  const reconciled: T = {
    ...input,
    destination_city: derivedDest || (input as any).destination_city,
    trip_title: derivedTitle || (input as any).trip_title,
    general_locator: derivedLocator || (input as any).general_locator,
    travel_start_date: startDate,
    travel_end_date: endDate,
    client_name: finalClientName,
    client_document: finalClientDocument,
    client_whatsapp: finalClientWhatsapp,
    client_email: finalClientEmail,
    contractors,
    passengers,
    flights: rawFlights,
    hotels: rawHotels,
    transfers: rawTransfers,
    tours: rawTours,
    tariff_rules: Object.keys(prevRules).length > 0 ? prevRules : (input as any).tariff_rules,
    includes: derivedIncludes,
    excludes: derivedExcludes,
    financial_details: {
      ...prevFin,
      currency: prevFin.currency || "BRL",
      total_amount_cents: derivedTotalCents,
      installments_count: derivedInstallmentsCount,
      payment_method: derivedPaymentMethod,
      receipt_info: derivedReceiptInfo,
      ...(enrichedSplits.length > 0 ? { payment_splits: enrichedSplits } : {}),
    },
  };

  const completeness = computeVoucherPartiesCompleteness(reconciled, {
    enrichedFromPassengersCount,
    enrichedFromCrmCount,
    enrichedFromTextCount,
  });

  return { reconciled, completeness };
}

export function computeVoucherPartiesCompleteness(
  dto: Pick<ReconcilableVoucherPayload, "contractors" | "passengers">,
  counts?: {
    enrichedFromPassengersCount?: number;
    enrichedFromCrmCount?: number;
    enrichedFromTextCount?: number;
  },
): VoucherPartiesCompletenessSummary {
  const contractors = Array.isArray(dto.contractors) ? dto.contractors : [];
  const passengers = Array.isArray(dto.passengers) ? dto.passengers : [];

  const items: ContractorCompletenessItem[] = contractors.map((c, index) => {
    const hasCpf = Boolean(c.cpf && cleanDigits(c.cpf).length >= 11);
    const hasPhone = Boolean(c.phone && cleanDigits(c.phone).length >= 10);
    const hasEmail = Boolean(c.email && c.email.includes("@"));
    const missingCoreFields: Array<"cpf" | "phone"> = [];
    if (!hasCpf) missingCoreFields.push("cpf");
    if (!hasPhone) missingCoreFields.push("phone");

    const missingOptionalFields: Array<"email" | "rg" | "birth_date" | "address"> = [];
    if (!hasEmail) missingOptionalFields.push("email");
    if (!c.rg) missingOptionalFields.push("rg");
    if (!c.birth_date) missingOptionalFields.push("birth_date");
    if (!c.address) missingOptionalFields.push("address");

    return {
      index,
      name: c.name || `Contratante ${index + 1}`,
      isComplete: hasCpf && hasPhone,
      hasCpf,
      hasPhone,
      hasEmail,
      missingCoreFields,
      missingOptionalFields,
      isAlsoPassenger: Boolean(c.is_also_passenger),
      enrichmentSources: Array.isArray(c.enrichment_sources) ? c.enrichment_sources : [],
    };
  });

  return {
    totalContractors: contractors.length,
    completeContractors: items.filter((i) => i.isComplete).length,
    contractorsWithCpf: items.filter((i) => i.hasCpf).length,
    contractorsWithPhone: items.filter((i) => i.hasPhone).length,
    contractorsWithEmail: items.filter((i) => i.hasEmail).length,
    totalPassengers: passengers.length,
    passengersWithDocument: passengers.filter((p) => Boolean(p.document || p.cpf)).length,
    enrichedFromPassengersCount: counts?.enrichedFromPassengersCount ?? 0,
    enrichedFromCrmCount: counts?.enrichedFromCrmCount ?? 0,
    enrichedFromTextCount: counts?.enrichedFromTextCount ?? 0,
    items,
  };
}

// ─── Paridade para OCR em Lote de Contratos (extractContractPackageFromOcrBatch) ─

export interface ContractBatchPayerLike {
  personType: "pf" | "pj";
  name: string;
  legalName: string;
  document: string;
  rg: string;
  birthDate: string;
  phone: string;
  email: string;
  address: string;
  cityState: string;
  legalRepresentativeName: string;
  legalRepresentativeCpf: string;
  isAlsoTraveler: boolean;
}

export interface ContractBatchPassengerLike {
  name: string;
  document: string;
  birthDate: string;
  boardingPoint: string;
}

export function reconcileContractBatchParties(params: {
  payers: ContractBatchPayerLike[];
  passengers: ContractBatchPassengerLike[];
  rawText?: string | null;
  crmMatches?: CrmPersonRecord[] | null;
  excludedStore?: ExcludedStoreIdentity | null;
}): {
  payers: ContractBatchPayerLike[];
  passengers: ContractBatchPassengerLike[];
} {
  const payers = params.payers.map((p) => ({
    ...p,
    name: cleanDisplayPersonName(p.name) || p.name,
    document: formatCpfCnpj(p.document, { strictMod11: false }) || p.document,
    phone: formatPhoneBr(p.phone) || p.phone,
    email: sanitizeEmail(p.email, params.excludedStore?.email) || p.email,
  }));

  const passengers = params.passengers.map((p) => ({
    ...p,
    name: cleanDisplayPersonName(p.name) || p.name,
    document: formatCpfCnpj(p.document, { strictMod11: false }) || p.document,
  }));

  // 1. Payer ⇄ Passenger
  for (const payer of payers) {
    if (payer.personType === "pj") continue;
    const pIdx = findUniquePersonMatchIndex({ name: payer.name, document: payer.document }, passengers);
    if (pIdx < 0) continue;
    const pax = passengers[pIdx];
    payer.isAlsoTraveler = true;

    const paxCpf = formatCpfCnpj(pax.document, { strictMod11: false });
    if (!payer.document && paxCpf) payer.document = paxCpf;
    if (!payer.birthDate && pax.birthDate) payer.birthDate = pax.birthDate;

    if (!pax.document && payer.document) pax.document = payer.document;
    if (!pax.birthDate && payer.birthDate) pax.birthDate = payer.birthDate;
  }

  // 2. Evidência textual
  if (params.rawText && params.rawText.trim().length >= 10) {
    const evidenceMap = harvestPersonEvidenceFromRawText(
      params.rawText,
      [...payers.map((p) => p.name), ...passengers.map((p) => p.name)],
      params.excludedStore,
    );
    for (const payer of payers) {
      const ev = evidenceMap.get(normalizePersonName(payer.name));
      if (!ev) continue;
      if (!payer.document && ev.cpf) payer.document = ev.cpf;
      if (!payer.rg && ev.rg) payer.rg = ev.rg;
      if (!payer.phone && ev.phone) payer.phone = ev.phone;
      if (!payer.email && ev.email) payer.email = ev.email;
      if (!payer.birthDate && ev.birth_date) payer.birthDate = ev.birth_date;
      if (!payer.address && ev.address) payer.address = ev.address;
    }
    for (const pax of passengers) {
      const ev = evidenceMap.get(normalizePersonName(pax.name));
      if (!ev) continue;
      if (!pax.document && ev.cpf) pax.document = ev.cpf;
      if (!pax.birthDate && ev.birth_date) pax.birthDate = ev.birth_date;
    }
  }

  // 3. CRM tenant-scoped
  const crmPool = (params.crmMatches || [])
    .map((r) => ({
      ...r,
      name: cleanDisplayPersonName(r.full_name || r.legal_name),
      cpf: formatCpfCnpj(r.document, { strictMod11: false }) || "",
      phone: formatPhoneBr(r.phone) || "",
      email: sanitizeEmail(r.email, params.excludedStore?.email) || "",
      birth_date: normalizeIsoDate(r.birth_date, { isBirthDate: true }) || "",
      rg: r.rg ? String(r.rg).trim() : "",
      address: r.address ? String(r.address).trim() : "",
      cityState: [r.city, r.state].filter(Boolean).join(" - "),
    }))
    .filter((r) => r.name.length >= 3);

  if (crmPool.length > 0) {
    for (const payer of payers) {
      const idx = findUniquePersonMatchIndex({ name: payer.name, document: payer.document }, crmPool);
      if (idx < 0) continue;
      const crm = crmPool[idx];
      if (!payer.document && crm.cpf) payer.document = crm.cpf;
      if (!payer.rg && crm.rg) payer.rg = crm.rg;
      if (!payer.phone && crm.phone) payer.phone = crm.phone;
      if (!payer.email && crm.email) payer.email = crm.email;
      if (!payer.birthDate && crm.birth_date) payer.birthDate = crm.birth_date;
      if (!payer.address && crm.address) payer.address = crm.address;
      if (!payer.cityState && crm.cityState) payer.cityState = crm.cityState;
    }
    for (const pax of passengers) {
      const idx = findUniquePersonMatchIndex({ name: pax.name, document: pax.document }, crmPool);
      if (idx < 0) continue;
      const crm = crmPool[idx];
      if (!pax.document && crm.cpf) pax.document = crm.cpf;
      if (!pax.birthDate && crm.birth_date) pax.birthDate = crm.birth_date;
    }
  }

  return { payers, passengers };
}
