/**
 * traveler-pack-and-trello.ts — Onda 4 (SPEC-001)
 * 1) Arte pública/compartilhável sanitizada: remove localizador/PNR, QR code e PII (CPF, passaporte, e-mail, telefone).
 * 2) Projeção operacional unidirecional para Trello Embarques: Waesy é a fonte soberana única; chave idempotente por trip_id.
 */

export interface SanitizedTravelShareArt {
  destination: string;
  dateRangeLabel: string;
  hotelDisplayName: string | null;
  highlights: string[];
  strippedSensitiveItemsCount: number;
  containsLocatorOrQr: false;
  containsPii: false;
}

const SENSITIVE_PATTERNS: RegExp[] = [
  /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, // CPF
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, // Email
  /\b(?:\+?55\s?)?(?:\(?\d{2}\)?\s?)?\d{4,5}-?\d{4}\b/g, // Telefone BR
  /\b(?:localizador|pnr|reserva|c[oó]digo|bilhete|e-?ticket)\s*[:#-]?\s*[A-Z0-9]{5,14}\b/gi, // Localizador/PNR/e-ticket
  /\b(?:qr\s*code|qrcode|data:image\/[^\s]+)\b/gi, // QR code / data URI
  /\b(?:passaporte|rg)\s*[:#-]?\s*[A-Z0-9.-]{5,15}\b/gi, // Passaporte / RG
];

function stripSensitiveText(input: string): { clean: string; strippedCount: number } {
  let clean = input;
  let strippedCount = 0;
  for (const pattern of SENSITIVE_PATTERNS) {
    const matches = clean.match(pattern);
    if (matches) {
      strippedCount += matches.length;
      clean = clean.replace(pattern, "").replace(/\s{2,}/g, " ").trim();
    }
  }
  return { clean, strippedCount };
}

/**
 * Gera payload de arte compartilhável garantindo ausência de localizador, QR code e documentos pessoais.
 */
export function buildSanitizedTravelShareArt(input: {
  destination: string;
  dateRangeLabel: string;
  hotelDisplayName?: string | null;
  rawHighlights?: string[];
  knownLocators?: string[];
}): SanitizedTravelShareArt {
  let strippedSensitiveItemsCount = 0;
  const knownLocators = (input.knownLocators || [])
    .map((l) => l.trim())
    .filter((l) => l.length >= 4);

  const sanitizeField = (val: string): string => {
    let out = val;
    for (const loc of knownLocators) {
      const rx = new RegExp(`\\b${loc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi");
      const m = out.match(rx);
      if (m) {
        strippedSensitiveItemsCount += m.length;
        out = out.replace(rx, "").replace(/\s{2,}/g, " ").trim();
      }
    }
    const res = stripSensitiveText(out);
    strippedSensitiveItemsCount += res.strippedCount;
    return res.clean;
  };

  const destination = sanitizeField(input.destination || "Destino");
  const dateRangeLabel = sanitizeField(input.dateRangeLabel || "");
  const hotelDisplayName = input.hotelDisplayName ? sanitizeField(input.hotelDisplayName) || null : null;
  const highlights = (input.rawHighlights || [])
    .map(sanitizeField)
    .filter((h) => h.length > 0);

  return {
    destination,
    dateRangeLabel,
    hotelDisplayName,
    highlights,
    strippedSensitiveItemsCount,
    containsLocatorOrQr: false,
    containsPii: false,
  };
}

export interface TrelloBoardingProjection {
  externalProjectionKey: string;
  sovereignSource: "waesy_travel_trips";
  action: "create_card" | "update_card" | "noop";
  existingCardId: string | null;
  title: string;
  listName: string;
  descriptionMarkdown: string;
  payloadFingerprint: string;
}

/**
 * Monta projeção operacional unidirecional para Trello Embarques.
 * Nunca cria segundo cartão para o mesmo `tripId`: usa `externalProjectionKey = waesy:trip:<storeId>:<tripId>`.
 */
export function buildTrelloBoardingProjection(input: {
  storeId: string;
  tripId: string;
  travelerDisplayName: string;
  destination: string;
  departureDateIso: string;
  operationalStage: "pre_boarding" | "ready_to_board" | "in_trip" | "completed" | "reaccommodation";
  pendingsCount: number;
  existingCardsByProjectionKey: Record<string, { cardId: string; payloadFingerprint?: string | null }>;
}): TrelloBoardingProjection {
  const externalProjectionKey = `waesy:trip:${input.storeId}:${input.tripId}`;
  const listByStage: Record<typeof input.operationalStage, string> = {
    pre_boarding: "Pré-Embarque",
    ready_to_board: "Pronto para Embarcar",
    in_trip: "Em Viagem",
    completed: "Pós-Viagem",
    reaccommodation: "Atenção / Reacomodação",
  };
  const listName = listByStage[input.operationalStage];
  const title = `[${input.departureDateIso.slice(0, 10)}] ${input.destination} — ${input.travelerDisplayName}`;
  const descriptionMarkdown = [
    `Fonte soberana: Waesy (\`${externalProjectionKey}\`)`,
    `Status operacional: ${listName}`,
    `Pendências abertas: ${input.pendingsCount}`,
    `Nota: Projeção unidirecional. Edições devem ocorrer no Waesy.`,
  ].join("\n");

  const payloadFingerprint = `${listName}|${title}|${input.pendingsCount}`;
  const existing = input.existingCardsByProjectionKey[externalProjectionKey];

  if (!existing) {
    return {
      externalProjectionKey,
      sovereignSource: "waesy_travel_trips",
      action: "create_card",
      existingCardId: null,
      title,
      listName,
      descriptionMarkdown,
      payloadFingerprint,
    };
  }

  return {
    externalProjectionKey,
    sovereignSource: "waesy_travel_trips",
    action: existing.payloadFingerprint === payloadFingerprint ? "noop" : "update_card",
    existingCardId: existing.cardId,
    title,
    listName,
    descriptionMarkdown,
    payloadFingerprint,
  };
}
