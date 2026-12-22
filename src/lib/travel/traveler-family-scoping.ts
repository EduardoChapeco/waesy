export type TravelerRole = "titular" | "acompanhante" | "crianca" | "bebe" | "pet";

export interface ScopedTravelerInput {
  id?: string;
  name?: string | null;
  full_name?: string | null;
  document?: string | null;
  document_type?: string | null;
  cpf?: string | null;
  rg?: string | null;
  birth_date?: string | null;
  age?: number | null;
  age_category?: string | null;
  phone?: string | null;
  email?: string | null;
  seat?: string | null;
  seat_number?: string | null;
  ticket_number?: string | null;
  is_lead?: boolean | null;
  is_lead_passenger?: boolean | null;
  room_number?: number | null;
  room_label?: string | null;
  family_group?: string | null;
  traveler_role?: TravelerRole | string | null;
  guardian_name?: string | null;
  documents_metadata?: Record<string, any> | null;
}

export interface NormalizedScopedTraveler {
  id?: string;
  name: string;
  document?: string | null;
  document_type?: string | null;
  cpf?: string | null;
  birth_date?: string | null;
  age?: number | null;
  age_category?: string | null;
  phone?: string | null;
  email?: string | null;
  seat?: string | null;
  ticket_number?: string | null;
  role: TravelerRole;
  roleLabel: string;
  isLead: boolean;
  roomNumber: number | null;
  roomLabel: string | null;
  familyGroup: string | null;
  guardianName: string | null;
}

export interface TravelerFamilyGroup {
  groupKey: string;
  roomNumber: number | null;
  title: string;
  leadName: string | null;
  members: NormalizedScopedTraveler[];
}

export interface ViewerFamilyScope {
  matchedTravelerName: string | null;
  roomNumber: number | null;
  familyGroup: string | null;
  familyMemberNames: string[];
}

const ROLE_LABELS: Record<TravelerRole, string> = {
  titular: "Titular",
  acompanhante: "Acompanhante",
  crianca: "Criança",
  bebe: "Bebê",
  pet: "Pet",
};

function normalizeStr(val?: string | null): string {
  return String(val || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

export function inferTravelerRole(pax: ScopedTravelerInput): TravelerRole {
  const meta = pax.documents_metadata && typeof pax.documents_metadata === "object" ? pax.documents_metadata : {};
  const explicit = String(pax.traveler_role || meta.traveler_role || "").trim().toLowerCase();
  if (explicit === "titular" || explicit === "acompanhante" || explicit === "crianca" || explicit === "bebe" || explicit === "pet") {
    return explicit;
  }

  const ageCat = String(pax.age_category || meta.age_category || "").trim().toLowerCase();
  const age = typeof pax.age === "number" ? pax.age : typeof meta.age === "number" ? meta.age : null;
  if (/pet|cachorro|gato|animal/.test(ageCat)) return "pet";
  if (/beb[eê]|infant|colo/.test(ageCat) || (age !== null && age < 2)) return "bebe";
  if (/crian[çc]a|child|chd|menor/.test(ageCat) || (age !== null && age >= 2 && age < 12)) return "crianca";

  if (pax.is_lead || pax.is_lead_passenger) return "titular";
  return "acompanhante";
}

function getLastSurname(name: string): string {
  const parts = normalizeStr(name).split(/\s+/).filter((p) => p.length > 2 && !["dos", "das", "del", "von"].includes(p));
  return parts.length > 0 ? parts[parts.length - 1] : "";
}

/**
 * Normaliza passageiros, garante no máximo 1 Titular por quarto/família e agrupa por quarto/família.
 */
export function groupTravelersByFamilyOrRoom(
  passengers: ScopedTravelerInput[],
  rooms?: Array<{ roomNumber?: number; room_number?: number; roomType?: string; room_type?: string; family_group?: string; passenger_names?: string[]; lead_passenger_name?: string }> | null,
): TravelerFamilyGroup[] {
  if (!Array.isArray(passengers) || passengers.length === 0) return [];

  const roomList = Array.isArray(rooms) ? rooms : [];

  const normalized: NormalizedScopedTraveler[] = passengers.map((raw) => {
    const meta = raw.documents_metadata && typeof raw.documents_metadata === "object" ? raw.documents_metadata : {};
    const name = String(raw.full_name || raw.name || "Viajante").trim();
    const normName = normalizeStr(name);

    let roomNumber: number | null =
      typeof raw.room_number === "number"
        ? raw.room_number
        : typeof meta.room_number === "number"
          ? meta.room_number
          : null;
    let familyGroup: string | null =
      (raw.family_group || meta.family_group || null) as string | null;

    if (roomNumber === null && roomList.length > 0) {
      const matchedRoom = roomList.find(
        (r) =>
          Array.isArray(r.passenger_names) &&
          r.passenger_names.some((pn) => normalizeStr(pn) === normName),
      );
      if (matchedRoom) {
        roomNumber = matchedRoom.roomNumber ?? matchedRoom.room_number ?? null;
        if (!familyGroup && matchedRoom.family_group) {
          familyGroup = matchedRoom.family_group;
        }
      }
    }

    const role = inferTravelerRole(raw);
    const guardianName = (raw.guardian_name || meta.guardian_name || null) as string | null;

    return {
      id: raw.id,
      name,
      document: raw.document || raw.cpf || meta.cpf || null,
      document_type: raw.document_type || null,
      cpf: raw.cpf || meta.cpf || null,
      birth_date: raw.birth_date || meta.birth_date || null,
      age: typeof raw.age === "number" ? raw.age : typeof meta.age === "number" ? meta.age : null,
      age_category: raw.age_category || meta.age_category || null,
      phone: raw.phone || meta.phone || null,
      email: raw.email || meta.email || null,
      seat: raw.seat || raw.seat_number || meta.seat || null,
      ticket_number: raw.ticket_number || meta.ticket_number || null,
      role,
      roleLabel: ROLE_LABELS[role],
      isLead: role === "titular",
      roomNumber,
      roomLabel: raw.room_label || (roomNumber ? `Quarto ${roomNumber}` : null),
      familyGroup,
      guardianName,
    };
  });

  // Se crianças/bebês/pets não tiverem roomNumber nem guardianName, vincula pelo sobrenome ao adulto titular mais próximo
  for (const pax of normalized) {
    if ((pax.role === "crianca" || pax.role === "bebe" || pax.role === "pet") && !pax.guardianName) {
      const childTokens = normalizeStr(pax.name).split(/\s+/).filter((t) => t.length > 2);
      const adultGuardian =
        normalized.find(
          (other) =>
            other !== pax &&
            (other.role === "titular" || other.role === "acompanhante") &&
            (pax.roomNumber !== null && other.roomNumber === pax.roomNumber
              ? true
              : childTokens.some((tok) => normalizeStr(other.name).includes(tok))),
        ) || null;
      if (adultGuardian) {
        pax.guardianName = adultGuardian.name;
        if (pax.roomNumber === null && adultGuardian.roomNumber !== null) {
          pax.roomNumber = adultGuardian.roomNumber;
          pax.roomLabel = adultGuardian.roomLabel;
        }
        if (!pax.familyGroup && adultGuardian.familyGroup) {
          pax.familyGroup = adultGuardian.familyGroup;
        }
      }
    }
  }

  const groupMap = new Map<string, TravelerFamilyGroup>();

  for (const pax of normalized) {
    const key =
      pax.roomNumber !== null
        ? `room-${pax.roomNumber}`
        : pax.familyGroup
          ? `fam-${normalizeStr(pax.familyGroup)}`
          : `surname-${getLastSurname(pax.name) || "grupo"}`;

    if (!groupMap.has(key)) {
      const roomDef =
        pax.roomNumber !== null
          ? roomList.find((r) => (r.roomNumber ?? r.room_number) === pax.roomNumber)
          : undefined;
      const surname = getLastSurname(pax.name);
      const capSurname = surname ? surname.charAt(0).toUpperCase() + surname.slice(1) : "";
      const title =
        pax.familyGroup ||
        roomDef?.family_group ||
        (pax.roomNumber !== null
          ? `Quarto ${pax.roomNumber}${roomDef?.roomType || roomDef?.room_type ? ` · ${roomDef?.roomType || roomDef?.room_type}` : ""}`
          : capSurname
            ? `Família ${capSurname}`
            : "Viajantes da Reserva");

      groupMap.set(key, {
        groupKey: key,
        roomNumber: pax.roomNumber,
        title,
        leadName: null,
        members: [],
      });
    }
    groupMap.get(key)!.members.push(pax);
  }

  // Garante exatamente 1 Titular por grupo (promove o primeiro adulto se nenhum for titular, e rebaixa excedentes)
  const groups = Array.from(groupMap.values());
  for (const grp of groups) {
    let leadAssigned = false;
    for (const m of grp.members) {
      if (m.role === "titular" && !leadAssigned) {
        leadAssigned = true;
        m.isLead = true;
        grp.leadName = m.name;
      } else if (m.role === "titular" && leadAssigned) {
        m.role = "acompanhante";
        m.roleLabel = ROLE_LABELS.acompanhante;
        m.isLead = false;
      }
    }
    if (!leadAssigned) {
      const firstAdult =
        grp.members.find((m) => m.role === "acompanhante") || grp.members[0];
      if (firstAdult && firstAdult.role !== "crianca" && firstAdult.role !== "bebe" && firstAdult.role !== "pet") {
        firstAdult.role = "titular";
        firstAdult.roleLabel = ROLE_LABELS.titular;
        firstAdult.isLead = true;
        grp.leadName = firstAdult.name;
      }
    }
  }

  return groups;
}

export function resolveViewerFamilyScope(input: {
  passengers: ScopedTravelerInput[];
  rooms?: any[] | null;
  viewerEmail?: string | null;
  viewerName?: string | null;
  viewerCpf?: string | null;
}): ViewerFamilyScope | null {
  const groups = groupTravelersByFamilyOrRoom(input.passengers, input.rooms);
  if (groups.length <= 1) return null;

  const vEmail = normalizeStr(input.viewerEmail);
  const vName = normalizeStr(input.viewerName);
  const vCpf = String(input.viewerCpf || "").replace(/\D/g, "");

  for (const grp of groups) {
    const matched = grp.members.find((m) => {
      if (vEmail && normalizeStr(m.email) === vEmail) return true;
      const mCpf = String(m.cpf || m.document || "").replace(/\D/g, "");
      if (vCpf && mCpf && mCpf === vCpf) return true;
      if (vName && normalizeStr(m.name) === vName) return true;
      return false;
    });
    if (matched) {
      return {
        matchedTravelerName: matched.name,
        roomNumber: grp.roomNumber,
        familyGroup: grp.title,
        familyMemberNames: grp.members.map((m) => m.name),
      };
    }
  }

  return null;
}

/**
 * Filtra passeios, traslados ou ingressos para exibir apenas os vinculados ao quarto/família do viajante
 * (ou itens compartilhados por toda a reserva quando não há restrição de quarto/passageiro).
 */
export function filterScopedTravelServices<T extends Record<string, any>>(
  items: T[],
  viewerScope: ViewerFamilyScope | null,
): T[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  if (!viewerScope) return items;

  const scopeNames = new Set(viewerScope.familyMemberNames.map((n) => normalizeStr(n)));

  return items.filter((item) => {
    const assignedRooms: number[] = Array.isArray(item?.assigned_room_numbers)
      ? item.assigned_room_numbers.map(Number).filter(Number.isFinite)
      : [];
    const assignedNames: string[] = Array.isArray(item?.assigned_passenger_names)
      ? item.assigned_passenger_names.map((n: any) => normalizeStr(String(n))).filter(Boolean)
      : [];

    if (assignedRooms.length === 0 && assignedNames.length === 0) {
      return true; // Item coletivo/geral da viagem
    }
    if (viewerScope.roomNumber !== null && assignedRooms.includes(viewerScope.roomNumber)) {
      return true;
    }
    if (assignedNames.some((n) => scopeNames.has(n))) {
      return true;
    }
    return false;
  });
}
