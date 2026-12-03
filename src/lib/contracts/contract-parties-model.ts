/**
 * Modelo Canônico de Partes do Contrato (Pagadores PF/PJ ≠ Viajantes + Signatários)
 * e utilitários de higienização de payload OCR.
 */

import type { StudioSignerDraft } from "@/lib/contracts/signer-roles";

export interface ContractPayerDraft {
  id: string;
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
  legalRepresentativeRole: string;
  isAlsoTraveler: boolean;
}

export interface ContractPassengerDraft {
  id: string;
  name: string;
  document: string;
  birthDate: string;
  boardingPoint: string;
  role: string;
  signContract: boolean;
}

export interface ContractPackageDraft {
  reservationCode: string;
  operatorName: string;
  destination: string;
  departureDate: string;
  returnDate: string;
  items: string[];
  totalCents: number;
  paymentMethod: string;
  paymentConditions: string;
}

export function createEmptyPayer(personType: "pf" | "pj" = "pf"): ContractPayerDraft {
  return {
    id: `payer_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    personType,
    name: "",
    legalName: "",
    document: "",
    rg: "",
    birthDate: "",
    phone: "",
    email: "",
    address: "",
    cityState: "",
    legalRepresentativeName: "",
    legalRepresentativeCpf: "",
    legalRepresentativeRole: "Sócio-Administrador",
    isAlsoTraveler: false,
  };
}

export function createEmptyPassenger(): ContractPassengerDraft {
  return {
    id: `pax_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: "",
    document: "",
    birthDate: "",
    boardingPoint: "",
    role: "Passageiro",
    signContract: false,
  };
}

/**
 * Remove strings "null", "undefined" e espaços vazios recursivamente em respostas OCR.
 */
export function sanitizeAiExtractionPayload<T>(obj: T): T {
  if (typeof obj === "string") {
    const val = obj.trim().toLowerCase();
    return ((val === "null" || val === "undefined" || val === "") ? "" : obj.trim()) as unknown as T;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeAiExtractionPayload(item)) as unknown as T;
  }
  if (typeof obj === "object" && obj !== null) {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      out[key] = sanitizeAiExtractionPayload(value);
    }
    return out as T;
  }
  return (obj ?? "") as T;
}

function normalizeIdentityKey(name?: string, doc?: string): string {
  const cleanDoc = String(doc || "").replace(/\D+/g, "");
  if (cleanDoc.length >= 6) return `doc:${cleanDoc}`;
  return `name:${String(name || "").trim().toLowerCase().replace(/\s+/g, " ")}`;
}

/**
 * Sincroniza signatários do envelope a partir de Pagadores (PF/PJ) e Viajantes,
 * evitando duplicidades quando o pagador também é viajante.
 */
export function syncSignersFromPayersAndTravelers(
  payers: ContractPayerDraft[],
  passengers: ContractPassengerDraft[],
  existingSigners: StudioSignerDraft[],
  palette: string[],
): StudioSignerDraft[] {
  const existingByKey = new Map<string, StudioSignerDraft>();
  for (const s of existingSigners) {
    const key = normalizeIdentityKey(s.name, s.cpf);
    if (key !== "name:") existingByKey.set(key, s);
  }

  const seen = new Set<string>();
  const result: StudioSignerDraft[] = [];

  const pushUnique = (
    candidate: Pick<StudioSignerDraft, "name" | "email" | "phone" | "cpf" | "role">,
  ) => {
    const key = normalizeIdentityKey(candidate.name, candidate.cpf);
    if (!candidate.name.trim() || seen.has(key)) return;
    seen.add(key);

    const prev = existingByKey.get(key);
    result.push({
      name: candidate.name.trim(),
      email: candidate.email || prev?.email || "",
      phone: candidate.phone || prev?.phone || "",
      cpf: candidate.cpf || prev?.cpf || "",
      role: candidate.role || prev?.role || "contractor",
      dispatchChannel: prev?.dispatchChannel || (candidate.phone ? "whatsapp" : "email"),
      authLevel: prev?.authLevel || "basic",
      requireFacialBiometrics: prev?.requireFacialBiometrics || false,
      signingOrderIndex: result.length + 1,
      profileId: prev?.profileId,
      colorCode: prev?.colorCode || palette[result.length % palette.length],
    });
  };

  for (const payer of payers) {
    if (payer.personType === "pj") {
      const repName = payer.legalRepresentativeName.trim() || payer.name.trim() || payer.legalName.trim();
      const repDoc = payer.legalRepresentativeCpf.trim() || payer.document.trim();
      pushUnique({
        name: repName,
        email: payer.email,
        phone: payer.phone,
        cpf: repDoc,
        role: "legal_representative",
      });
    } else {
      pushUnique({
        name: payer.name,
        email: payer.email,
        phone: payer.phone,
        cpf: payer.document,
        role: "contractor",
      });
    }
  }

  for (const pax of passengers) {
    if (!pax.signContract) continue;
    pushUnique({
      name: pax.name,
      email: "",
      phone: "",
      cpf: pax.document,
      role: result.length === 0 ? "lead_traveler" : "traveler",
    });
  }

  if (result.length === 0 && existingSigners.length > 0) {
    return existingSigners;
  }

  return result;
}
