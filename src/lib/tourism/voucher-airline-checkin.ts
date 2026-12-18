import { GLOBAL_AIRLINES_CATALOG } from "@/lib/data/airlines-cruises-catalog";
import { sanitizePlaceholderCode } from "@/lib/ai/ocr-payload-sanitizer";

export interface AirlineCheckinInfo {
  iataCode: string;
  airlineName: string;
  checkinUrl: string;
  windowHint: string;
}

const DIRECT_CHECKIN_MAP: Record<
  string,
  { name: string; checkinUrl: string; windowHint: string; aliases: string[] }
> = {
  LA: {
    name: "LATAM Airlines",
    checkinUrl: "https://www.latamairlines.com/br/pt/check-in",
    windowHint: "Check-in abre até 48h antes do voo (ou check-in automático elegível)",
    aliases: ["latam", "tam", "latam brasil", "latam airlines"],
  },
  G3: {
    name: "GOL Linhas Aéreas",
    checkinUrl: "https://b2c.voegol.com.br/check-in/",
    windowHint: "Check-in abre 48h antes em voos nacionais e 24h em internacionais",
    aliases: ["gol", "voegol", "gol linhas aereas"],
  },
  AD: {
    name: "Azul Linhas Aéreas",
    checkinUrl: "https://checkin.voeazul.com.br/",
    windowHint: "Check-in abre 72h antes em voos nacionais e 48h em internacionais",
    aliases: ["azul", "voeazul", "azul linhas aereas"],
  },
  "2Z": {
    name: "Voepass",
    checkinUrl: "https://www.voepass.com.br/",
    windowHint: "Check-in online disponível até 48h antes do embarque",
    aliases: ["voepass", "passaredo"],
  },
  TP: {
    name: "TAP Air Portugal",
    checkinUrl: "https://www.flytap.com/pt-br/check-in",
    windowHint: "Check-in online abre 36h antes do voo",
    aliases: ["tap", "tap air portugal", "flytap"],
  },
  CM: {
    name: "Copa Airlines",
    checkinUrl: "https://checkin.copaair.com/",
    windowHint: "Check-in online abre 24h antes do voo",
    aliases: ["copa", "copa airlines"],
  },
  AR: {
    name: "Aerolíneas Argentinas",
    checkinUrl: "https://www.aerolineas.com.ar/pt-br/check-in",
    windowHint: "Check-in online abre 48h antes (doméstico) ou 24h (internacional)",
    aliases: ["aerolineas", "aerolineas argentinas"],
  },
  AV: {
    name: "Avianca",
    checkinUrl: "https://www.avianca.com/br/pt/check-in/",
    windowHint: "Check-in online abre 48h antes do voo",
    aliases: ["avianca"],
  },
  AA: {
    name: "American Airlines",
    checkinUrl: "https://www.aa.com/reservation/flightCheckInViewReservationsAccess.do",
    windowHint: "Check-in online abre 24h antes do voo",
    aliases: ["american", "american airlines"],
  },
  UA: {
    name: "United Airlines",
    checkinUrl: "https://www.united.com/en/us/checkin",
    windowHint: "Check-in online abre 24h antes do voo",
    aliases: ["united", "united airlines"],
  },
  DL: {
    name: "Delta Air Lines",
    checkinUrl: "https://www.delta.com/PCCOciWeb/findBy.action",
    windowHint: "Check-in online abre 24h antes do voo",
    aliases: ["delta", "delta air lines"],
  },
  AF: {
    name: "Air France",
    checkinUrl: "https://wwws.airfrance.com.br/check-in",
    windowHint: "Check-in online abre 30h antes do voo",
    aliases: ["air france", "airfrance"],
  },
  KL: {
    name: "KLM",
    checkinUrl: "https://www.klm.com.br/check-in",
    windowHint: "Check-in online abre 30h antes do voo",
    aliases: ["klm"],
  },
  IB: {
    name: "Iberia",
    checkinUrl: "https://www.iberia.com/br/autocheckin-online/",
    windowHint: "Check-in online abre 24h antes do voo",
    aliases: ["iberia"],
  },
  LH: {
    name: "Lufthansa",
    checkinUrl: "https://www.lufthansa.com/br/pt/online-check-in",
    windowHint: "Check-in online abre 30h antes do voo",
    aliases: ["lufthansa"],
  },
  EK: {
    name: "Emirates",
    checkinUrl: "https://www.emirates.com/br/portuguese/manage-booking/online-check-in/",
    windowHint: "Check-in online abre 48h antes do voo",
    aliases: ["emirates"],
  },
  QR: {
    name: "Qatar Airways",
    checkinUrl: "https://cki.qatarairways.com/cki/dashboard",
    windowHint: "Check-in online abre 48h antes do voo",
    aliases: ["qatar", "qatar airways"],
  },
  UX: {
    name: "Air Europa",
    checkinUrl: "https://www.aireuropa.com/br/pt/aea/check-in.html",
    windowHint: "Check-in online abre 48h antes do voo",
    aliases: ["air europa", "aireuropa"],
  },
  AZ: {
    name: "ITA Airways",
    checkinUrl: "https://www.ita-airways.com/pt_br/fly-ita/check-in.html",
    windowHint: "Check-in online abre 48h antes do voo",
    aliases: ["ita", "ita airways", "alitalia"],
  },
};

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function extractIataFromFlightNumber(flightNumber?: string | null): string | null {
  if (!flightNumber) return null;
  const cleaned = flightNumber.trim().toUpperCase();
  const match = cleaned.match(/^([A-Z0-9]{2})\s*\d+/);
  return match ? match[1] : null;
}

export function resolveAirlineCheckinInfo(
  airlineNameOrCode?: string | null,
  flightNumber?: string | null,
): AirlineCheckinInfo | null {
  const rawName = (airlineNameOrCode || "").trim();
  const normalized = normalizeText(rawName);
  const flightPrefix = extractIataFromFlightNumber(flightNumber);

  // 1. Direct IATA code match from airline field or flight number prefix
  const candidateCodes = [rawName.toUpperCase(), flightPrefix].filter(Boolean) as string[];
  for (const code of candidateCodes) {
    const direct = DIRECT_CHECKIN_MAP[code];
    if (direct) {
      return {
        iataCode: code,
        airlineName: direct.name,
        checkinUrl: direct.checkinUrl,
        windowHint: direct.windowHint,
      };
    }
  }

  // 2. Alias match on airline name
  if (normalized) {
    for (const [iataCode, entry] of Object.entries(DIRECT_CHECKIN_MAP)) {
      if (entry.aliases.some((alias) => normalized.includes(alias))) {
        return {
          iataCode,
          airlineName: entry.name,
          checkinUrl: entry.checkinUrl,
          windowHint: entry.windowHint,
        };
      }
    }

    // 3. Fallback to GLOBAL_AIRLINES_CATALOG website
    const catalogHit = GLOBAL_AIRLINES_CATALOG.find(
      (a) =>
        a.iata_code.toUpperCase() === rawName.toUpperCase() ||
        normalizeText(a.name).includes(normalized) ||
        normalized.includes(normalizeText(a.name)),
    );
    if (catalogHit?.website) {
      return {
        iataCode: catalogHit.iata_code,
        airlineName: catalogHit.name,
        checkinUrl: catalogHit.website,
        windowHint: "Consulte a janela de check-in online no site da companhia aérea",
      };
    }
  }

  return null;
}

const EXTRA_PLACEHOLDER_LOCATORS = new Set([
  "A DEFINIR",
  "PENDENTE",
  "NAO INFORMADO",
  "NÃO INFORMADO",
  "SEM LOCALIZADOR",
  "N/A",
  "NA",
  "-",
  "—",
  "TBD",
]);

function cleanCandidateLocator(raw: unknown): string | null {
  const sanitized = sanitizePlaceholderCode(typeof raw === "string" ? raw : null);
  if (!sanitized) return null;
  const upper = sanitized.trim().toUpperCase();
  if (!upper || EXTRA_PLACEHOLDER_LOCATORS.has(upper)) return null;
  return sanitized.trim();
}

export function resolveFlightLocator(flight: Record<string, any> | null | undefined): string | null {
  if (!flight) return null;
  return (
    cleanCandidateLocator(flight.airline_locator) ||
    cleanCandidateLocator(flight.locator) ||
    cleanCandidateLocator(flight.pnr) ||
    cleanCandidateLocator(flight.gds_locator) ||
    null
  );
}
