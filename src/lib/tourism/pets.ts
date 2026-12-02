export type TravelPetSpecies = "dog" | "cat" | "other";
export type TravelPetTransportMode = "cabin" | "cargo" | "car" | "bus";

export interface TravelPetDTO {
  id: string;
  name?: string;
  species: TravelPetSpecies;
  weight_kg?: number | null;
  transport_mode?: TravelPetTransportMode;
  notes?: string;
}

export const TRAVEL_PET_SPECIES_LABELS: Record<TravelPetSpecies, string> = {
  dog: "Cão",
  cat: "Gato",
  other: "Outro",
};

export const TRAVEL_PET_TRANSPORT_LABELS: Record<TravelPetTransportMode, string> = {
  cabin: "Cabine",
  cargo: "Porão / Despachado",
  car: "Carro",
  bus: "Ônibus",
};

function sanitizeSpecies(raw: unknown): TravelPetSpecies {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "cat" || s === "gato") return "cat";
  if (s === "other" || s === "outro") return "other";
  return "dog";
}

function sanitizeTransportMode(raw: unknown): TravelPetTransportMode | undefined {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "cabin" || s === "cabine") return "cabin";
  if (s === "cargo" || s === "porao" || s === "porão") return "cargo";
  if (s === "car" || s === "carro") return "car";
  if (s === "bus" || s === "onibus" || s === "ônibus") return "bus";
  return undefined;
}

export function normalizeTravelPetsList(raw: unknown): TravelPetDTO[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item, idx) => {
      const weightRaw = item.weight_kg ?? item.weightKg ?? item.peso_kg;
      const parsedWeight =
        weightRaw !== undefined && weightRaw !== null && weightRaw !== ""
          ? Number(String(weightRaw).replace(",", "."))
          : null;
      const weightKg =
        parsedWeight !== null && Number.isFinite(parsedWeight) && parsedWeight >= 0
          ? Math.round(parsedWeight * 10) / 10
          : null;

      return {
        id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `pet-${idx + 1}`,
        name: typeof item.name === "string" && item.name.trim() ? item.name.trim() : undefined,
        species: sanitizeSpecies(item.species ?? item.especie),
        weight_kg: weightKg,
        transport_mode: sanitizeTransportMode(item.transport_mode ?? item.transportMode),
        notes: typeof item.notes === "string" && item.notes.trim() ? item.notes.trim() : undefined,
      };
    });
}

export function formatTravelPetsSummary(pets: TravelPetDTO[]): string {
  if (!Array.isArray(pets) || pets.length === 0) return "";
  if (pets.length === 1) {
    const p = pets[0];
    const parts = [TRAVEL_PET_SPECIES_LABELS[p.species]];
    if (p.weight_kg !== null && p.weight_kg !== undefined) {
      parts.push(`${p.weight_kg} kg`);
    }
    if (p.transport_mode) {
      parts.push(TRAVEL_PET_TRANSPORT_LABELS[p.transport_mode]);
    }
    return `1 pet (${parts.join(" · ")})`;
  }
  const maxWeight = pets.reduce((max, p) => Math.max(max, p.weight_kg || 0), 0);
  return maxWeight > 0 ? `${pets.length} pets (até ${maxWeight} kg)` : `${pets.length} pets`;
}
