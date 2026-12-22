import { sanitizePlaceholderCode } from "@/lib/ai/ocr-payload-sanitizer";

export interface ExtractedAviationLocator {
  code: string;
  kind: "airline" | "gds" | "generic";
  airlineHint?: string;
  index: number;
}

export interface ExtractedEticket {
  ticketNumber: string;
  formatted: string;
  index: number;
}

const FALSE_POSITIVE_PNR_WORDS = new Set([
  "BRASIL",
  "BRAZIL",
  "LATAM1",
  "ADULTO",
  "CRIANCA",
  "INFANT",
  "HOTEL1",
  "SEGURO",
  "VOLTAR",
  "IDA000",
  "VOUCHE",
  "RESERV",
  "CODIGO",
  "BILHET",
  "TICKET",
  "FLIGHT",
  "AEREO1",
  "TARIFA",
  "ECONOM",
  "DIRECT",
  "DIRETO",
  "CONEXA",
  "STATUS",
  "CHECKI",
  "BAGAGE",
  "MALAS1",
  "PASSAG",
  "NOME01",
  "CPF000",
  "CNPJ00",
  "EMAIL1",
  "ACTIVE",
  "CONFIRM",
  "ISSUED",
  "CANCEL",
  "CANCELADO",
  "CONFIRMADO",
  "EMITIDO",
  "PENDENTE",
  "INCLUSO",
  "REGULAR",
  "PRIVATIVO",
  "STANDARD",
  "DELUXE",
  "ALLINC",
  "GERAL",
  "GLOBAL",
  "UNICO",
  "PEDIDO",
  "ORCAMENTO",
  "PROPOSTA",
  "EMISSAO",
]);

const AIRLINE_PATTERNS: Array<{ pattern: RegExp; canonical: string }> = [
  { pattern: /\b(?:LATAM|TAM|LA|JJ)\b/i, canonical: "LATAM" },
  { pattern: /\b(?:GOL|G3|SMILES)\b/i, canonical: "GOL" },
  { pattern: /\b(?:AZUL|AD)\b/i, canonical: "Azul" },
  { pattern: /\b(?:TAP|TP)\b/i, canonical: "TAP" },
  { pattern: /\b(?:COPA|CM)\b/i, canonical: "Copa Airlines" },
  { pattern: /\b(?:AVIANCA|AV)\b/i, canonical: "Avianca" },
  { pattern: /\b(?:AMERICAN|AA)\b/i, canonical: "American Airlines" },
  { pattern: /\b(?:AIR\s*FRANCE|AF)\b/i, canonical: "Air France" },
  { pattern: /\b(?:KLM|KL)\b/i, canonical: "KLM" },
  { pattern: /\b(?:IBERIA|IB)\b/i, canonical: "Iberia" },
  { pattern: /\b(?:AEROLINEAS|AR)\b/i, canonical: "Aerolíneas Argentinas" },
  { pattern: /\b(?:UNITED|UA)\b/i, canonical: "United" },
  { pattern: /\b(?:DELTA|DL)\b/i, canonical: "Delta" },
  { pattern: /\b(?:LUFTHANSA|LH)\b/i, canonical: "Lufthansa" },
  { pattern: /\b(?:BRITISH|BA)\b/i, canonical: "British Airways" },
  { pattern: /\b(?:EMIRATES|EK)\b/i, canonical: "Emirates" },
  { pattern: /\b(?:QATAR|QR)\b/i, canonical: "Qatar Airways" },
  { pattern: /\b(?:TURKISH|TK)\b/i, canonical: "Turkish Airlines" },
  { pattern: /\b(?:SKY|H2)\b/i, canonical: "SKY Airline" },
  { pattern: /\b(?:JETSMART|JA)\b/i, canonical: "JetSMART" },
  { pattern: /\b(?:AIR\s*EUROPA|UX)\b/i, canonical: "Air Europa" },
  { pattern: /\b(?:VOEPASS|2Z)\b/i, canonical: "Voepass" },
];

export function detectCanonicalAirlineName(text?: string | null): string | undefined {
  if (!text) return undefined;
  for (const entry of AIRLINE_PATTERNS) {
    if (entry.pattern.test(text)) return entry.canonical;
  }
  return undefined;
}

/**
 * Valida se um token alfanumérico é um código PNR aéreo plausível (5-7 chars, sem ser palavra comum ou só dígitos).
 */
export function isValidAirPnrCode(raw?: string | null, sourceText?: string): string | undefined {
  const sanitized = sanitizePlaceholderCode(raw, sourceText);
  if (!sanitized) return undefined;
  const upper = sanitized.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (upper.length < 5 || upper.length > 7) return undefined;
  if (/^\d+$/.test(upper)) return undefined; // PNR aéreo padrão possui letras; números puros são pedidos/recibos
  if (FALSE_POSITIVE_PNR_WORDS.has(upper)) return undefined;
  // Requer ao menos 1 letra e (se 6+ letras puras, evita palavras comuns portuguesas/inglesas conhecidas)
  if (!/[A-Z]/.test(upper)) return undefined;
  if (/^[A-Z]{7}$/.test(upper)) return undefined;
  return upper;
}

function inferAirlineAroundIndex(text: string, index: number): string | undefined {
  const windowStart = Math.max(0, index - 220);
  const windowEnd = Math.min(text.length, index + 140);
  const slice = text.slice(windowStart, windowEnd);
  return detectCanonicalAirlineName(slice);
}

/**
 * Extrai localizadores aéreos (PNR da Cia e GDS) com associação contextual por companhia aérea.
 */
export function extractAviationLocatorsFromText(text: string): ExtractedAviationLocator[] {
  if (!text || text.trim().length < 6) return [];

  const results: ExtractedAviationLocator[] = [];
  const seen = new Set<string>();

  const pushCandidate = (
    rawCode: string | undefined,
    kind: "airline" | "gds" | "generic",
    index: number,
    explicitAirline?: string,
  ) => {
    const valid = isValidAirPnrCode(rawCode, text);
    if (!valid) return;
    const airlineHint =
      detectCanonicalAirlineName(explicitAirline) || inferAirlineAroundIndex(text, index);
    const dedupKey = `${valid}:${kind}:${airlineHint || ""}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    results.push({ code: valid, kind, airlineHint, index });
  };

  // 1) Padrões explícitos de Localizador da Cia Aérea / PNR (exige separador ':'/'#'/'-' ou rótulo direto sem capturar palavras como "Geral")
  const airlineLocatorRegex =
    /(?:localizador(?:\s+(?:da\s+)?(?:cia(?:\s+a[ée]rea)?|companhia(?:\s+a[ée]rea)?|a[ée]reo|voo|latam|gol|azul|tap|copa|avianca|american))?|c[óo]d(?:igo)?(?:\s+de)?\s+reserva(?:\s+(?:da\s+)?(?:cia|a[ée]rea))?|pnr(?:\s+a[ée]reo)?|record\s+locator|airline\s+(?:ref|locator|pnr|code)|booking\s+ref(?:erence)?|loc\.?\s*(?:cia|a[ée]reo)?)(?:\s*\([^)]{1,30}\))?\s*[:#\-]\s*([A-Z0-9]{5,7})\b/gi;

  let m: RegExpExecArray | null;
  while ((m = airlineLocatorRegex.exec(text)) !== null) {
    pushCandidate(m[1], "airline", m.index, m[0]);
  }

  // 2) Padrões explícitos de GDS (Amadeus / Sabre / Galileo / Travelport / Localizador GDS)
  const gdsLocatorRegex =
    /(?:localizador\s+gds|gds\s+locator|amadeus|sabre|galileo|travelport|c[óo]digo\s+gds)(?:\s*\([^)]{1,30}\))?\s*[:#\-]?\s*([A-Z0-9]{5,7})\b/gi;
  while ((m = gdsLocatorRegex.exec(text)) !== null) {
    pushCandidate(m[1], "gds", m.index, m[0]);
  }

  // 3) Padrões inline "LATAM: XK9P2M", "GOL (G3) - QW8R4T", "Cia: Azul / Loc: P9K2M1"
  const inlineAirlineLocRegex =
    /\b(LATAM|GOL|AZUL|TAP|COPA|AVIANCA|AMERICAN|AIR\s*FRANCE|KLM|IBERIA|UNITED|DELTA|SKY|JETSMART|G3|LA|AD|TP|JJ)\b[^\n]{0,40}?(?:loc(?:alizador)?|pnr|reserva|ref)?\s*[:\-\/]\s*([A-Z0-9]{6})\b/gi;
  while ((m = inlineAirlineLocRegex.exec(text)) !== null) {
    pushCandidate(m[2], "airline", m.index, m[1]);
  }

  return results;
}

/**
 * Extrai e-tickets IATA de 13 dígitos (ex: 957-2315171486, 127 1234567890, 5772315171486),
 * ignorando CPFs, telefones e linhas digitáveis de boleto.
 */
export function extractEticketsFromText(text: string): ExtractedEticket[] {
  if (!text || text.trim().length < 13) return [];

  const results: ExtractedEticket[] = [];
  const seen = new Set<string>();

  // Padrão 1: com rótulo explícito (Bilhete / E-ticket / ETK / Ticket)
  const labeledRegex =
    /(?:e-?ticket|etk|bilhete(?:\s+a[ée]reo)?|ticket(?:\s+n[°ºo]?)?|n[°ºo]\s*do\s*bilhete)\s*[:#\-]?\s*(\d{3})[\s\-]?(\d{10})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = labeledRegex.exec(text)) !== null) {
    const digits = `${m[1]}${m[2]}`;
    if (seen.has(digits)) continue;
    seen.add(digits);
    results.push({
      ticketNumber: digits,
      formatted: `${m[1]}-${m[2]}`,
      index: m.index,
    });
  }

  // Padrão 2: prefixos IATA comuns no Brasil/Américas/Europa sem depender de rótulo próximo
  const iataPrefixRegex =
    /(?<!\d)(001|014|016|045|057|074|075|125|127|134|139|176|220|230|577|957)[\s\-]?(\d{10})(?!\d)/g;
  while ((m = iataPrefixRegex.exec(text)) !== null) {
    const digits = `${m[1]}${m[2]}`;
    if (seen.has(digits)) continue;
    // Garante que não faz parte de sequência maior (ex: código de barras 44-48 dígitos)
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 4);
    if (/^\s*\d{3,}/.test(after)) continue;
    seen.add(digits);
    results.push({
      ticketNumber: digits,
      formatted: `${m[1]}-${m[2]}`,
      index: m.index,
    });
  }

  return results;
}

export function normalizeEticketNumber(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 13) return digits;
  const trimmed = raw.trim();
  return trimmed.length >= 6 ? trimmed : undefined;
}

function normalizeNameTokens(name?: string | null): string[] {
  if (!name) return [];
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .split(/\s+/)
    .filter((t) => t.length >= 3);
}

/**
 * Coalesce e preenche `locator`, `airline_locator`, `gds_locator` nos voos e `ticket_number` nos passageiros
 * combinando retorno da IA + extração determinística do texto bruto/mecânico.
 */
export function backfillFlightLocatorsAndTickets<
  TFlight extends Record<string, any>,
  TPassenger extends Record<string, any>,
>(input: {
  text?: string;
  flights?: TFlight[] | null;
  passengers?: TPassenger[] | null;
  generalLocator?: string | null;
}): {
  flights: TFlight[];
  passengers: TPassenger[];
} {
  const sourceText = input.text || "";
  const generalUpper = input.generalLocator?.trim().toUpperCase();
  const extractedLocators = extractAviationLocatorsFromText(sourceText);
  const extractedTickets = extractEticketsFromText(sourceText);

  const flights = (Array.isArray(input.flights) ? input.flights : []).map((fl) => {
    const cleanLoc = isValidAirPnrCode(fl?.locator, sourceText) || sanitizePlaceholderCode(fl?.locator, sourceText);
    const cleanAir =
      isValidAirPnrCode(fl?.airline_locator, sourceText) ||
      sanitizePlaceholderCode(fl?.airline_locator, sourceText);
    const cleanGds =
      isValidAirPnrCode(fl?.gds_locator, sourceText) ||
      sanitizePlaceholderCode(fl?.gds_locator, sourceText);

    let airlineLoc = cleanAir;
    let gdsLoc = cleanGds;
    let primaryLoc = cleanLoc || airlineLoc || gdsLoc;

    const flightAirline = detectCanonicalAirlineName(
      [fl?.airline, fl?.airline_name, fl?.flight_number].filter(Boolean).join(" "),
    );

    if ((!primaryLoc || (generalUpper && primaryLoc.toUpperCase() === generalUpper)) && extractedLocators.length > 0) {
      const matchedAir =
        (flightAirline &&
          extractedLocators.find(
            (c) =>
              c.airlineHint === flightAirline &&
              c.kind !== "gds" &&
              c.code !== generalUpper,
          )) ||
        extractedLocators.find((c) => c.kind === "airline" && c.code !== generalUpper) ||
        extractedLocators.find((c) => c.code !== generalUpper);

      const matchedGds =
        (flightAirline &&
          extractedLocators.find(
            (c) => c.airlineHint === flightAirline && c.kind === "gds" && c.code !== generalUpper,
          )) ||
        extractedLocators.find((c) => c.kind === "gds" && c.code !== generalUpper);

      if (matchedAir && !airlineLoc) airlineLoc = matchedAir.code;
      if (matchedGds && !gdsLoc) gdsLoc = matchedGds.code;
      if (airlineLoc || gdsLoc) {
        primaryLoc = airlineLoc || gdsLoc;
      }
    }

    return {
      ...fl,
      ...(primaryLoc ? { locator: primaryLoc } : {}),
      ...(airlineLoc ? { airline_locator: airlineLoc } : {}),
      ...(gdsLoc ? { gds_locator: gdsLoc } : {}),
    };
  });

  const usedTickets = new Set<string>();
  const rawPassengers = Array.isArray(input.passengers) ? input.passengers : [];

  const passengers = rawPassengers.map((pax) => {
    const existing = normalizeEticketNumber(pax?.ticket_number);
    if (existing) {
      usedTickets.add(existing);
      return { ...pax, ticket_number: existing };
    }
    return pax;
  });

  if (extractedTickets.length > 0 && passengers.length > 0) {
    const upperText = sourceText
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase();

    for (let i = 0; i < passengers.length; i++) {
      if (passengers[i]?.ticket_number) continue;
      const tokens = normalizeNameTokens(passengers[i]?.name);
      if (tokens.length === 0) continue;

      // Procura ticket mais próximo do nome do passageiro no texto
      let bestTicket: ExtractedEticket | undefined;
      let bestDistance = 450;
      for (const t of extractedTickets) {
        if (usedTickets.has(t.ticketNumber)) continue;
        const searchStart = Math.max(0, t.index - 400);
        const searchSlice = upperText.slice(searchStart, t.index + 150);
        const hitCount = tokens.filter((tok) => searchSlice.includes(tok)).length;
        if (hitCount >= Math.min(2, tokens.length)) {
          const idxInSlice = searchSlice.indexOf(tokens[0]);
          const dist = Math.abs(t.index - (searchStart + idxInSlice));
          if (dist < bestDistance) {
            bestDistance = dist;
            bestTicket = t;
          }
        }
      }
      if (bestTicket) {
        usedTickets.add(bestTicket.ticketNumber);
        passengers[i] = { ...passengers[i], ticket_number: bestTicket.ticketNumber };
      }
    }

    // Fallback posicional se 1 passageiro ou contagem exata de tickets restantes == passageiros sem ticket
    const missingIndices = passengers
      .map((p, idx) => (!p?.ticket_number ? idx : -1))
      .filter((idx) => idx !== -1);
    const remainingTickets = extractedTickets.filter((t) => !usedTickets.has(t.ticketNumber));
    if (
      missingIndices.length > 0 &&
      (remainingTickets.length === missingIndices.length ||
        (passengers.length === 1 && remainingTickets.length >= 1))
    ) {
      missingIndices.forEach((pIdx, k) => {
        if (remainingTickets[k]) {
          usedTickets.add(remainingTickets[k].ticketNumber);
          passengers[pIdx] = {
            ...passengers[pIdx],
            ticket_number: remainingTickets[k].ticketNumber,
          };
        }
      });
    }
  }

  return { flights, passengers };
}
