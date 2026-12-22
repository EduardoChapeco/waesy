import { classifyFlightJourneyDirections } from "@/lib/tourism/proposal-normalization";
import type { VoucherEmergencyContact } from "@/types/travel-vouchers";

export interface LocalEmergencyPreset {
  name: string;
  phone: string;
  category: string;
  description: string;
  is24h: boolean;
}

export const DEFAULT_LOCAL_EMERGENCY_NUMBERS: LocalEmergencyPreset[] = [
  {
    name: "Polícia Militar",
    phone: "190",
    category: "Segurança Pública",
    description: "Emergências policiais e segurança imediata",
    is24h: true,
  },
  {
    name: "SAMU",
    phone: "192",
    category: "Urgência Médica",
    description: "Atendimento médico móvel e ambulância",
    is24h: true,
  },
  {
    name: "Corpo de Bombeiros",
    phone: "193",
    category: "Resgate & Incêndio",
    description: "Resgate, acidentes e incêndios",
    is24h: true,
  },
  {
    name: "Polícia Rodoviária Federal",
    phone: "191",
    category: "Rodovias",
    description: "Emergências e ocorrências em rodovias",
    is24h: true,
  },
  {
    name: "Defesa Civil",
    phone: "199",
    category: "Apoio Local",
    description: "Alertas climáticos e apoio civil",
    is24h: true,
  },
];

export interface UnifiedEmergencyGroups {
  agencyContacts: VoucherEmergencyContact[];
  localContacts: Array<VoucherEmergencyContact & { description?: string }>;
}

function normalizePhoneDigits(phone?: string | null): string {
  return String(phone || "").replace(/\D/g, "");
}

/**
 * Consolida e separa contatos de emergência em:
 * 1) Nossos Contatos (Agência, Plantão 24h, Seguro Viagem)
 * 2) Números Locais (Receptivo/Guias cadastrados + Serviços Públicos Locais)
 */
export function buildUnifiedEmergencyGroups(params: {
  agencyName?: string | null;
  agencyPhone?: string | null;
  insuranceProvider?: string | null;
  insurancePhone?: string | null;
  voucherEmergencyContacts?: VoucherEmergencyContact[] | null;
  studioLocalContacts?: VoucherEmergencyContact[] | null;
  portalLocalContacts?: Array<{ name?: string; role?: string; phone?: string; whatsapp?: string }> | null;
}): UnifiedEmergencyGroups {
  const agencyContacts: VoucherEmergencyContact[] = [];
  const seenAgency = new Set<string>();

  const pushAgency = (c: VoucherEmergencyContact) => {
    const digits = normalizePhoneDigits(c.phone);
    const key = `${digits || c.name}`.toLowerCase();
    if (!c.name && !digits) return;
    if (seenAgency.has(key)) return;
    seenAgency.add(key);
    agencyContacts.push(c);
  };

  if (params.agencyPhone) {
    pushAgency({
      name: params.agencyName || "Agência Responsável",
      category: "Nosso Plantão & WhatsApp",
      phone: params.agencyPhone,
      whatsapp: true,
      is24h: true,
    });
  }

  if (params.insurancePhone) {
    pushAgency({
      name: params.insuranceProvider || "Seguro Viagem",
      category: "Assistência 24h",
      phone: params.insurancePhone,
      whatsapp: false,
      is24h: true,
    });
  }

  if (Array.isArray(params.voucherEmergencyContacts)) {
    for (const c of params.voucherEmergencyContacts) {
      if (!c) continue;
      pushAgency({
        name: c.name || "Contato de Apoio",
        category: c.category || "Agência / Operação",
        phone: c.phone || "",
        whatsapp: Boolean(c.whatsapp),
        is24h: Boolean(c.is24h),
      });
    }
  }

  const localContacts: Array<VoucherEmergencyContact & { description?: string }> = [];
  const seenLocal = new Set<string>();

  const pushLocal = (c: VoucherEmergencyContact & { description?: string }) => {
    const digits = normalizePhoneDigits(c.phone);
    const key = `${digits || c.name}`.toLowerCase();
    if (!c.name && !digits) return;
    if (seenLocal.has(key)) return;
    seenLocal.add(key);
    localContacts.push(c);
  };

  if (Array.isArray(params.studioLocalContacts)) {
    for (const lc of params.studioLocalContacts) {
      if (!lc) continue;
      pushLocal({
        name: lc.name || "Apoio Local",
        category: lc.category || "Contato Local",
        phone: lc.phone || "",
        whatsapp: Boolean(lc.whatsapp),
        is24h: Boolean(lc.is24h),
      });
    }
  }

  if (Array.isArray(params.portalLocalContacts)) {
    for (const lc of params.portalLocalContacts) {
      if (!lc) continue;
      const phone = lc.phone || lc.whatsapp || "";
      if (!phone && !lc.name) continue;
      pushLocal({
        name: lc.name || "Receptivo Local",
        category: lc.role || "Guia / Receptivo",
        phone,
        whatsapp: Boolean(lc.whatsapp),
        is24h: false,
      });
    }
  }

  for (const preset of DEFAULT_LOCAL_EMERGENCY_NUMBERS) {
    pushLocal({
      name: preset.name,
      category: preset.category,
      phone: preset.phone,
      whatsapp: false,
      is24h: preset.is24h,
      description: preset.description,
    });
  }

  return { agencyContacts, localContacts };
}

export interface ClassifiedVoucherFlight<T = Record<string, any>> {
  flight: T;
  index: number;
  direction: "ida" | "volta" | "trecho";
  directionLabel: string;
}

/**
 * Classifica os voos do voucher em Ida, Volta ou Trecho com base na direção
 * explícita ou sequência de origem/destino, mantendo compatibilidade com propostas.
 */
export function classifyVoucherFlights<T extends Record<string, any>>(
  flights: T[],
): {
  items: ClassifiedVoucherFlight<T>[];
  outbound: ClassifiedVoucherFlight<T>[];
  inbound: ClassifiedVoucherFlight<T>[];
  other: ClassifiedVoucherFlight<T>[];
} {
  if (!Array.isArray(flights) || flights.length === 0) {
    return { items: [], outbound: [], inbound: [], other: [] };
  }

  const journeyInfo = classifyFlightJourneyDirections(flights as any[]);
  const items: ClassifiedVoucherFlight<T>[] = flights.map((flight, index) => {
    const info = journeyInfo[index] || {
      direction: "trecho" as const,
      journeyIndex: index,
      legInJourney: 0,
      journeySize: 1,
    };
    const isConnection = info.legInJourney > 0 && info.journeySize > 1;
    const directionLabel =
      info.direction === "ida"
        ? isConnection
          ? "Voo de Ida · Conexão"
          : "Voo de Ida"
        : info.direction === "volta"
          ? isConnection
            ? "Voo de Volta · Conexão"
            : "Voo de Volta"
          : `Trecho ${index + 1}`;
    return { flight, index, direction: info.direction, directionLabel };
  });

  return {
    items,
    outbound: items.filter((item) => item.direction === "ida"),
    inbound: items.filter((item) => item.direction === "volta"),
    other: items.filter((item) => item.direction === "trecho"),
  };
}
