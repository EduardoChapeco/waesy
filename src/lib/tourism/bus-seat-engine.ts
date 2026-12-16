/**
 * bus-seat-engine.ts — Motor canônico 2D de Frota, Poltronas, Taxas e RBAC de Visibilidade.
 * Suporta layouts reais 2+1 (DD 43 Leito Total), 2+2 (Executivo/Semi-Leito), 1+1 e Double Decker.
 */

import type { SeatCategory, SeatCell, SeatElementType } from "@/services/vehicle-layouts.functions";

export type TransportMode = "bus" | "cruise" | "flight" | "mixed";
export type SeatSelectionMode = "free" | "paid" | "paid_by_category" | "disabled";

export interface VehicleLayoutSnapshot {
  layout_id?: string | null;
  name?: string | null;
  vehicle_type?: "bus" | "van" | "plane" | "microbus";
  supplier_name?: string | null;
  coach_theme?: "modern_light" | "executive_dark" | "panoramic_vip" | null;
  amenities_summary?: string[];
  coach_photos?: Array<{ type?: "image" | "video"; url: string; caption?: string }>;
  rows: number;
  cols: number;
  is_double_decker: boolean;
  deck1_label: string;
  deck2_label?: string | null;
  seat_map: SeatCell[];
}

export interface SeatReservationRecord {
  id: string;
  seat_number: number;
  seat_label: string;
  deck: number;
  seat_category?: SeatCategory | string | null;
  seat_fee_cents: number;
  package_price_cents: number;
  total_amount_cents: number;
  amount_paid_cents: number;
  status: "held" | "confirmed" | "boarded" | "cancelled" | "expired";
  payment_status: "pending" | "deposit_paid" | "paid" | "exempt";
  payment_method?: string | null;
  booking_source: "online_checkout" | "manual_seller" | "magic_link";
  hold_expires_at?: string | null;
  hold_session_token?: string | null;
  seller_profile_id?: string | null;
  customer_profile_id?: string | null;
  lead_id?: string | null;
  customer_id?: string | null;
  passenger_name?: string | null;
  passenger_document?: string | null;
  passenger_phone?: string | null;
  passenger_email?: string | null;
  passenger_birth_date?: string | null;
  document_type?: string | null;
  document_expiry?: string | null;
  document_status?: "missing" | "valid" | "warning_6m" | "expired" | null;
  ocr_metadata?: Record<string, any> | null;
  chat_thread_id?: string | null;
  boarding_point?: string | null;
  boarding_point_id?: string | null;
  boarded_at?: string | null;
  voucher_code?: string | null;
  voucher_issued_at?: string | null;
  is_own_reservation?: boolean;
  masked_for_seller?: boolean;
  tenders?: Array<{
    id?: string;
    method: string;
    status: string;
    amount_cents: number;
    installments?: number;
    due_date?: string | null;
  }>;
}

export interface SeatPricingPolicy {
  seat_selection_mode: SeatSelectionMode;
  default_seat_fee_cents: number;
  seat_category_fees?: Record<string, number> | null;
  require_payment_to_select_seat: boolean;
  seat_hold_minutes: number;
}

export type SeatViewerRole = "public" | "customer" | "seller" | "manager";

export const STRUCTURAL_ELEMENT_LABELS: Record<Exclude<SeatElementType, "seat">, string> = {
  aisle: "Corredor",
  wc: "Banheiro",
  door: "Porta",
  driver: "Motorista",
  stairs: "Escada",
  empty: "",
  kitchen: "Copa",
  guide: "Guia",
  frigobar: "Frigobar",
  cafeteira: "Cafeteira",
  vip_room: "Sala VIP",
  hall: "Hall",
  geladeira: "Geladeira",
};

export const SEAT_CATEGORY_LABELS: Record<SeatCategory, string> = {
  convencional: "Convencional",
  executivo: "Executivo",
  semi_leito: "Semi-Leito",
  leito: "Leito",
  leito_cama: "Leito Cama",
};

/**
 * Gera o croqui fiel do Ônibus Leito Total 43 Lugares DD (configuração 2+1):
 * - Piso Superior (deck 2): P-01 a P-31, Frigobar, Escada, Cafeteira e Cafeteira/Frigobar no fundo.
 * - Piso Inferior (deck 1): Sala VIP, Escada, Banheiro, Hall de Entrada, P-32 a P-43 e Geladeira Elétrica.
 */
export function generateDD43LeitoTotalSeatMap(): {
  rows: number;
  cols: number;
  is_double_decker: boolean;
  deck1_label: string;
  deck2_label: string;
  total_capacity: number;
  seat_map: SeatCell[];
} {
  const map: SeatCell[] = [];

  // PISO SUPERIOR (deck 2) — 11 fileiras x 4 colunas (2+1: col 0, 1 | col 2 corredor | col 3 individual)
  const upperLeftPairs: Array<[number, number]> = [
    [1, 2],
    [4, 5],
    [7, 8],
    [9, 10],
    [11, 12],
    [14, 15],
    [17, 18],
    [20, 21],
    [23, 24],
    [26, 27],
    [29, 30],
  ];
  const upperRightCol: Array<{ type: SeatElementType; label: string; seatNum?: number }> = [
    { type: "seat", label: "03", seatNum: 3 },
    { type: "seat", label: "06", seatNum: 6 },
    { type: "frigobar", label: "Frigobar" },
    { type: "stairs", label: "Escada" },
    { type: "seat", label: "13", seatNum: 13 },
    { type: "seat", label: "16", seatNum: 16 },
    { type: "seat", label: "19", seatNum: 19 },
    { type: "seat", label: "22", seatNum: 22 },
    { type: "seat", label: "25", seatNum: 25 },
    { type: "seat", label: "28", seatNum: 28 },
    { type: "seat", label: "31", seatNum: 31 },
  ];

  for (let r = 0; r < upperLeftPairs.length; r++) {
    const [leftA, leftB] = upperLeftPairs[r];
    map.push({
      r,
      c: 0,
      type: "seat",
      label: String(leftA).padStart(2, "0"),
      deck: 2,
      category: "leito",
      status: "available",
    });
    map.push({
      r,
      c: 1,
      type: "seat",
      label: String(leftB).padStart(2, "0"),
      deck: 2,
      category: "leito",
      status: "available",
    });
    if (r === upperLeftPairs.length - 1) {
      map.push({ r, c: 2, type: "cafeteira", label: "Cafeteira / Frigobar", deck: 2 });
    } else {
      map.push({ r, c: 2, type: "aisle", label: "", deck: 2 });
    }
    const rightCell = upperRightCol[r];
    map.push({
      r,
      c: 3,
      type: rightCell.type,
      label: rightCell.label,
      deck: 2,
      category: rightCell.type === "seat" ? "leito" : undefined,
      status: rightCell.type === "seat" ? "available" : undefined,
    });
  }

  // PISO INFERIOR (deck 1) — 6 fileiras x 4 colunas (Sala VIP, WC, Hall, P-32 a P-43, Geladeira Elétrica)
  map.push({ r: 0, c: 0, type: "driver", label: "Motorista", deck: 1 });
  map.push({ r: 0, c: 1, type: "vip_room", label: "Sala VIP", deck: 1 });
  map.push({ r: 0, c: 2, type: "vip_room", label: "Sala VIP", deck: 1 });
  map.push({ r: 0, c: 3, type: "stairs", label: "Escada", deck: 1 });

  map.push({ r: 1, c: 0, type: "wc", label: "Banheiro", deck: 1 });
  map.push({ r: 1, c: 1, type: "wc", label: "WC", deck: 1 });
  map.push({ r: 1, c: 2, type: "hall", label: "Hall Entrada", deck: 1 });
  map.push({ r: 1, c: 3, type: "door", label: "Entrada", deck: 1 });

  const lowerRows: Array<[number, number, number]> = [
    [32, 33, 34],
    [35, 36, 37],
    [38, 39, 40],
    [41, 42, 43],
  ];

  lowerRows.forEach(([sA, sB, sC], idx) => {
    const r = idx + 2;
    map.push({
      r,
      c: 0,
      type: "seat",
      label: String(sA).padStart(2, "0"),
      deck: 1,
      category: "leito_cama",
      status: "available",
    });
    map.push({
      r,
      c: 1,
      type: "seat",
      label: String(sB).padStart(2, "0"),
      deck: 1,
      category: "leito_cama",
      status: "available",
    });
    if (idx === lowerRows.length - 1) {
      map.push({ r, c: 2, type: "geladeira", label: "Geladeira Elétrica", deck: 1 });
    } else {
      map.push({ r, c: 2, type: "aisle", label: "", deck: 1 });
    }
    map.push({
      r,
      c: 3,
      type: "seat",
      label: String(sC).padStart(2, "0"),
      deck: 1,
      category: "leito_cama",
      status: "available",
    });
  });

  return {
    rows: 11,
    cols: 4,
    is_double_decker: true,
    deck1_label: "Piso Inferior (Leito Cama)",
    deck2_label: "Piso Superior (Leito Total)",
    total_capacity: 43,
    seat_map: map,
  };
}

export type FleetPresetId =
  | "dd_43_leito"
  | "dd_60"
  | "dd_64"
  | "ld_44"
  | "exec_46"
  | "semi_42"
  | "leito_28"
  | "micro_28"
  | "van_15"
  | "van_18";

export interface FleetPresetMeta {
  id: FleetPresetId;
  name: string;
  subtitle: string;
  capacity: number;
  isDoubleDecker: boolean;
  layoutRatio: "2+1" | "2+2" | "1+2";
}

export const FLEET_MODEL_PRESETS: FleetPresetMeta[] = [
  {
    id: "dd_43_leito",
    name: "43L Double Decker Leito Total (2+1)",
    subtitle: "Piso Sup.: P-01..P-31 + Frigobar/Escada/Cafeteira · Piso Inf.: Sala VIP + WC + P-32..P-43 + Geladeira.",
    capacity: 43,
    isDoubleDecker: true,
    layoutRatio: "2+1",
  },
  {
    id: "dd_60",
    name: "60L Double Decker (12 Leito Cama + 48 Semi-Leito)",
    subtitle: "G8 DD · Piso 1: 12 Leito Cama + WC + Escada · Piso 2: 48 Semi-Leito Panorâmico (2+2).",
    capacity: 60,
    isDoubleDecker: true,
    layoutRatio: "2+2",
  },
  {
    id: "dd_64",
    name: "64L Double Decker Turismo (16 Inf. + 48 Sup.)",
    subtitle: "Alta capacidade · Piso 1: 16 Poltronas + WC + Frigobar · Piso 2: 48 Executivo (2+2).",
    capacity: 64,
    isDoubleDecker: true,
    layoutRatio: "2+2",
  },
  {
    id: "ld_44",
    name: "44L Low Driver (LD) Semi-Leito",
    subtitle: "Piso Único elevado · 11 fileiras 2+2 · Cabine baixa, frigobar e WC traseiro.",
    capacity: 44,
    isDoubleDecker: false,
    layoutRatio: "2+2",
  },
  {
    id: "exec_46",
    name: "46L Executivo Rodoviário (2+2)",
    subtitle: "Piso Único · 12 fileiras 2+2 · 46 poltronas exatas + WC + Frigobar traseiro.",
    capacity: 46,
    isDoubleDecker: false,
    layoutRatio: "2+2",
  },
  {
    id: "semi_42",
    name: "42L Semi-Leito Conforto (2+2)",
    subtitle: "Piso Único · 11 fileiras 2+2 · 42 poltronas Semi-Leito exatas + WC traseiro.",
    capacity: 42,
    isDoubleDecker: false,
    layoutRatio: "2+2",
  },
  {
    id: "leito_28",
    name: "28L Leito Turismo Piso Único (2+1)",
    subtitle: "Piso Único VIP · 10 fileiras 2+1 · 28 poltronas Leito largas + Cafeteira + WC.",
    capacity: 28,
    isDoubleDecker: false,
    layoutRatio: "2+1",
  },
  {
    id: "micro_28",
    name: "28L Micro-ônibus Executivo (2+2)",
    subtitle: "Compacto para grupos e transfers · 7 fileiras 2+2 · 28 poltronas exatas.",
    capacity: 28,
    isDoubleDecker: false,
    layoutRatio: "2+2",
  },
  {
    id: "van_15",
    name: "15L Van Executiva (Sprinter / Master)",
    subtitle: "Transfers e grupos privativos · 15 poltronas reais em chassi compacto.",
    capacity: 15,
    isDoubleDecker: false,
    layoutRatio: "1+2",
  },
  {
    id: "van_18",
    name: "18L Van Executiva Longa",
    subtitle: "Chassi longo · 18 poltronas reais com corredor lateral.",
    capacity: 18,
    isDoubleDecker: false,
    layoutRatio: "1+2",
  },
];

function buildExactSingleDeck2x2(
  targetSeats: number,
  category: SeatCategory,
  hasWc: boolean,
): {
  rows: number;
  cols: number;
  is_double_decker: boolean;
  deck1_label: string;
  deck2_label: null;
  total_capacity: number;
  seat_map: SeatCell[];
} {
  const map: SeatCell[] = [
    { r: 0, c: 0, type: "driver", label: "Motorista", deck: 1 },
    { r: 0, c: 1, type: "guide", label: "Guia", deck: 1 },
    { r: 0, c: 2, type: "aisle", label: "", deck: 1 },
    { r: 0, c: 3, type: "empty", label: "", deck: 1 },
    { r: 0, c: 4, type: "door", label: "Entrada", deck: 1 },
  ];

  let seatNum = 1;
  let r = 1;
  const seatCols = [0, 1, 3, 4];

  while (seatNum <= targetSeats) {
    map.push({ r, c: 2, type: "aisle", label: "", deck: 1 });
    for (const c of seatCols) {
      if (seatNum <= targetSeats) {
        map.push({
          r,
          c,
          type: "seat",
          label: String(seatNum).padStart(2, "0"),
          deck: 1,
          category,
          status: "available",
        });
        seatNum++;
      } else {
        map.push({ r, c, type: "empty", label: "", deck: 1 });
      }
    }
    r++;
  }

  if (hasWc) {
    map.push({ r, c: 0, type: "frigobar", label: "Frigobar", deck: 1 });
    map.push({ r, c: 1, type: "empty", label: "", deck: 1 });
    map.push({ r, c: 2, type: "hall", label: "Acesso", deck: 1 });
    map.push({ r, c: 3, type: "empty", label: "", deck: 1 });
    map.push({ r, c: 4, type: "wc", label: "WC", deck: 1 });
    r++;
  }

  return {
    rows: r,
    cols: 5,
    is_double_decker: false,
    deck1_label: "Salão Principal",
    deck2_label: null,
    total_capacity: targetSeats,
    seat_map: map,
  };
}

function buildExactDoubleDecker2x2(
  upperTarget: number,
  lowerTarget: number,
  upperCategory: SeatCategory,
  lowerCategory: SeatCategory,
): {
  rows: number;
  cols: number;
  is_double_decker: boolean;
  deck1_label: string;
  deck2_label: string;
  total_capacity: number;
  seat_map: SeatCell[];
} {
  const map: SeatCell[] = [];
  const seatCols = [0, 1, 3, 4];
  let seatNum = 1;

  // Piso Superior (deck 2)
  let r2 = 0;
  while (seatNum <= upperTarget) {
    map.push({ r: r2, c: 2, type: "aisle", label: "", deck: 2 });
    for (const c of seatCols) {
      if (seatNum <= upperTarget) {
        map.push({
          r: r2,
          c,
          type: "seat",
          label: String(seatNum).padStart(2, "0"),
          deck: 2,
          category: upperCategory,
          status: "available",
        });
        seatNum++;
      } else {
        map.push({ r: r2, c, type: "empty", label: "", deck: 2 });
      }
    }
    r2++;
  }
  map.push({ r: r2, c: 0, type: "stairs", label: "Escada", deck: 2 });
  map.push({ r: r2, c: 1, type: "empty", label: "", deck: 2 });
  map.push({ r: r2, c: 2, type: "cafeteira", label: "Cafeteira", deck: 2 });
  map.push({ r: r2, c: 3, type: "empty", label: "", deck: 2 });
  map.push({ r: r2, c: 4, type: "frigobar", label: "Frigobar", deck: 2 });
  r2++;

  // Piso Inferior (deck 1)
  map.push({ r: 0, c: 0, type: "driver", label: "Motorista", deck: 1 });
  map.push({ r: 0, c: 1, type: "guide", label: "Guia", deck: 1 });
  map.push({ r: 0, c: 2, type: "aisle", label: "", deck: 1 });
  map.push({ r: 0, c: 3, type: "stairs", label: "Escada", deck: 1 });
  map.push({ r: 0, c: 4, type: "door", label: "Entrada", deck: 1 });

  let r1 = 1;
  const totalTarget = upperTarget + lowerTarget;
  while (seatNum <= totalTarget) {
    map.push({ r: r1, c: 2, type: "aisle", label: "", deck: 1 });
    for (const c of seatCols) {
      if (seatNum <= totalTarget) {
        map.push({
          r: r1,
          c,
          type: "seat",
          label: String(seatNum).padStart(2, "0"),
          deck: 1,
          category: lowerCategory,
          status: "available",
        });
        seatNum++;
      } else {
        map.push({ r: r1, c, type: "empty", label: "", deck: 1 });
      }
    }
    r1++;
  }
  map.push({ r: r1, c: 0, type: "geladeira", label: "Geladeira", deck: 1 });
  map.push({ r: r1, c: 1, type: "empty", label: "", deck: 1 });
  map.push({ r: r1, c: 2, type: "hall", label: "Hall", deck: 1 });
  map.push({ r: r1, c: 3, type: "empty", label: "", deck: 1 });
  map.push({ r: r1, c: 4, type: "wc", label: "WC", deck: 1 });
  r1++;

  return {
    rows: Math.max(r2, r1),
    cols: 5,
    is_double_decker: true,
    deck1_label: "Piso Inferior (Leito Cama)",
    deck2_label: "Piso Superior (Panorâmico)",
    total_capacity: totalTarget,
    seat_map: map,
  };
}

function buildExactVanOr2x1(
  targetSeats: number,
  category: SeatCategory,
  hasWc: boolean,
): {
  rows: number;
  cols: number;
  is_double_decker: boolean;
  deck1_label: string;
  deck2_label: null;
  total_capacity: number;
  seat_map: SeatCell[];
} {
  const map: SeatCell[] = [
    { r: 0, c: 0, type: "driver", label: "Motorista", deck: 1 },
    { r: 0, c: 1, type: "guide", label: "Guia", deck: 1 },
    { r: 0, c: 2, type: "aisle", label: "", deck: 1 },
    { r: 0, c: 3, type: "door", label: "Entrada", deck: 1 },
  ];

  let seatNum = 1;
  let r = 1;
  const seatCols = [0, 1, 3];
  while (seatNum <= targetSeats) {
    map.push({ r, c: 2, type: "aisle", label: "", deck: 1 });
    for (const c of seatCols) {
      if (seatNum <= targetSeats) {
        map.push({
          r,
          c,
          type: "seat",
          label: String(seatNum).padStart(2, "0"),
          deck: 1,
          category,
          status: "available",
        });
        seatNum++;
      } else {
        map.push({ r, c, type: "empty", label: "", deck: 1 });
      }
    }
    r++;
  }

  if (hasWc) {
    map.push({ r, c: 0, type: "cafeteira", label: "Cafeteira", deck: 1 });
    map.push({ r, c: 1, type: "frigobar", label: "Frigobar", deck: 1 });
    map.push({ r, c: 2, type: "hall", label: "Acesso", deck: 1 });
    map.push({ r, c: 3, type: "wc", label: "WC", deck: 1 });
    r++;
  }

  return {
    rows: r,
    cols: 4,
    is_double_decker: false,
    deck1_label: "Salão Principal",
    deck2_label: null,
    total_capacity: targetSeats,
    seat_map: map,
  };
}

/**
 * Gera planta fiel com contagem exata de poltronas para os 10 presets brasileiros de frota.
 */
export function generateFleetPresetSeatMap(presetId: FleetPresetId) {
  switch (presetId) {
    case "dd_43_leito":
      return generateDD43LeitoTotalSeatMap();
    case "dd_60":
      return buildExactDoubleDecker2x2(48, 12, "semi_leito", "leito_cama");
    case "dd_64":
      return buildExactDoubleDecker2x2(48, 16, "executivo", "leito");
    case "ld_44":
      return buildExactSingleDeck2x2(44, "semi_leito", true);
    case "exec_46":
      return buildExactSingleDeck2x2(46, "executivo", true);
    case "semi_42":
      return buildExactSingleDeck2x2(42, "semi_leito", true);
    case "leito_28":
      return buildExactVanOr2x1(28, "leito", true);
    case "micro_28":
      return buildExactSingleDeck2x2(28, "executivo", false);
    case "van_15":
      return buildExactVanOr2x1(15, "executivo", false);
    case "van_18":
      return buildExactVanOr2x1(18, "executivo", false);
  }
}

/**
 * Calcula a taxa de marcação de uma poltrona conforme a política configurada na excursão.
 */
export function resolveSeatFeeCents(
  cell: Pick<SeatCell, "category" | "fee_cents">,
  policy?: Partial<SeatPricingPolicy> | null,
): number {
  const mode = policy?.seat_selection_mode || "free";
  if (mode === "free" || mode === "disabled") return 0;

  if (typeof cell.fee_cents === "number" && cell.fee_cents > 0) {
    return Math.round(cell.fee_cents);
  }

  if (mode === "paid_by_category" && cell.category && policy?.seat_category_fees) {
    const catFee = Number(policy.seat_category_fees[cell.category] ?? 0);
    if (Number.isFinite(catFee) && catFee >= 0) return Math.round(catFee);
  }

  const def = Number(policy?.default_seat_fee_cents ?? 0);
  return Number.isFinite(def) && def > 0 ? Math.round(def) : 0;
}

/**
 * Aplica isolamento RBAC de privacidade sobre uma reserva de assento:
 * - `manager`: vê todos os dados.
 * - `seller`: vê dados completos apenas de reservas com `seller_profile_id === viewerProfileId`;
 *   reservas de outros vendedores são mascaradas como `Ocupada` (sem PII).
 * - `customer`: vê dados completos apenas se `customer_profile_id === viewerProfileId`.
 * - `public`: nunca recebe PII (nome, documento, telefone, e-mail, vendedor).
 */
export function maskSeatReservationForViewer(
  reservation: SeatReservationRecord,
  viewerRole: SeatViewerRole,
  viewerProfileId?: string | null,
): SeatReservationRecord {
  // Segurança Zero-Trust (P0-1): hold_session_token NUNCA é retornado em projeções de leitura
  const isOwnSeller =
    viewerRole === "seller" &&
    Boolean(viewerProfileId) &&
    reservation.seller_profile_id === viewerProfileId;

  const isOwnCustomer =
    viewerRole === "customer" &&
    Boolean(viewerProfileId) &&
    reservation.customer_profile_id === viewerProfileId;

  if (viewerRole === "manager" || isOwnSeller || isOwnCustomer) {
    return {
      id: reservation.id,
      seat_number: reservation.seat_number,
      seat_label: reservation.seat_label,
      deck: reservation.deck,
      seat_category: reservation.seat_category ?? null,
      seat_fee_cents: reservation.seat_fee_cents,
      package_price_cents: reservation.package_price_cents,
      total_amount_cents: reservation.total_amount_cents,
      amount_paid_cents: reservation.amount_paid_cents,
      status: reservation.status,
      payment_status: reservation.payment_status,
      payment_method: reservation.payment_method ?? null,
      booking_source: reservation.booking_source,
      hold_expires_at: reservation.hold_expires_at ?? null,
      hold_session_token: null,
      seller_profile_id: viewerRole === "manager" ? reservation.seller_profile_id ?? null : null,
      customer_profile_id: viewerRole === "manager" ? reservation.customer_profile_id ?? null : null,
      lead_id: reservation.lead_id ?? null,
      customer_id: reservation.customer_id ?? null,
      passenger_name: reservation.passenger_name ?? null,
      passenger_document: reservation.passenger_document ?? null,
      passenger_phone: reservation.passenger_phone ?? null,
      passenger_email: reservation.passenger_email ?? null,
      passenger_birth_date: reservation.passenger_birth_date ?? null,
      document_type: reservation.document_type ?? null,
      document_expiry: reservation.document_expiry ?? null,
      document_status: reservation.document_status ?? (reservation.passenger_document ? "valid" : "missing"),
      ocr_metadata: reservation.ocr_metadata ?? null,
      chat_thread_id: reservation.chat_thread_id ?? null,
      boarding_point: reservation.boarding_point ?? null,
      boarding_point_id: reservation.boarding_point_id ?? null,
      boarded_at: reservation.boarded_at ?? null,
      voucher_code: reservation.voucher_code ?? null,
      voucher_issued_at: reservation.voucher_issued_at ?? null,
      is_own_reservation: true,
      masked_for_seller: false,
    };
  }

  // Allowlist estrita para público e reservas de outros vendedores (Zero PII / Zero tokens / Zero valores)
  return {
    id: reservation.id,
    seat_number: reservation.seat_number,
    seat_label: reservation.seat_label,
    deck: reservation.deck,
    seat_category: reservation.seat_category ?? null,
    seat_fee_cents: reservation.seat_fee_cents,
    package_price_cents: 0,
    total_amount_cents: 0,
    amount_paid_cents: 0,
    status: reservation.status,
    payment_status: "pending",
    payment_method: null,
    booking_source: "online_checkout",
    hold_expires_at: reservation.status === "held" ? reservation.hold_expires_at ?? null : null,
    hold_session_token: null,
    seller_profile_id: null,
    customer_profile_id: null,
    lead_id: null,
    customer_id: null,
    passenger_name: null,
    passenger_document: null,
    passenger_phone: null,
    passenger_email: null,
    passenger_birth_date: null,
    document_type: null,
    document_expiry: null,
    document_status: null,
    ocr_metadata: null,
    chat_thread_id: null,
    boarding_point: null,
    boarding_point_id: null,
    boarded_at: null,
    voucher_code: null,
    voucher_issued_at: null,
    is_own_reservation: false,
    masked_for_seller: viewerRole === "seller",
  };
}

/**
 * Converte um array legado `BusSeatDTO[]` em `VehicleLayoutSnapshot` 2+2 para fallback seguro.
 */
export function buildFallbackSnapshotFromLegacySeats(
  seats: Array<{
    seat_number: number;
    row: number;
    column: "A" | "B" | "C" | "D";
    floor?: 1 | 2;
    status?: string;
  }>,
): VehicleLayoutSnapshot {
  const colIndexMap: Record<"A" | "B" | "C" | "D", number> = { A: 0, B: 1, C: 3, D: 4 };
  const decks = Array.from(new Set(seats.map((s) => (Number(s.floor) === 2 ? 2 : 1))));
  const maxRow = seats.reduce((acc, s) => Math.max(acc, Number(s.row || 1)), 1);
  const cells: SeatCell[] = [];

  for (const deck of decks.length > 0 ? decks : [1]) {
    if (deck === 1) {
      cells.push({ r: 0, c: 0, type: "driver", label: "Motorista", deck: 1 });
      cells.push({ r: 0, c: 1, type: "guide", label: "Guia", deck: 1 });
      cells.push({ r: 0, c: 2, type: "aisle", label: "", deck: 1 });
      cells.push({ r: 0, c: 3, type: "empty", label: "", deck: 1 });
      cells.push({ r: 0, c: 4, type: "door", label: "Entrada", deck: 1 });
    }
    const deckSeats = seats.filter((s) => (Number(s.floor) === 2 ? 2 : 1) === deck);
    const deckMaxRow = deckSeats.reduce((acc, s) => Math.max(acc, Number(s.row || 1)), 1);
    const rowOffset = deck === 1 ? 1 : 0;

    for (let r = 1; r <= deckMaxRow; r++) {
      cells.push({ r: r + rowOffset - 1, c: 2, type: "aisle", label: "", deck });
    }

    for (const s of deckSeats) {
      cells.push({
        r: Math.max(1, Number(s.row || 1)) + rowOffset - 1,
        c: colIndexMap[s.column] ?? 0,
        type: "seat",
        label: String(s.seat_number).padStart(2, "0"),
        deck,
        category: deck === 2 ? "semi_leito" : "executivo",
        status: s.status === "blocked" ? "blocked" : "available",
      });
    }

    const rearRow = deckMaxRow + rowOffset;
    cells.push({ r: rearRow, c: 0, type: "frigobar", label: "Frigobar", deck });
    cells.push({ r: rearRow, c: 1, type: "empty", label: "", deck });
    cells.push({ r: rearRow, c: 2, type: "hall", label: "Acesso", deck });
    cells.push({ r: rearRow, c: 3, type: "empty", label: "", deck });
    cells.push({ r: rearRow, c: 4, type: "wc", label: "WC", deck });
  }

  return {
    name: "Layout Padrão",
    vehicle_type: "bus",
    rows: maxRow + 2,
    cols: 5,
    is_double_decker: decks.length > 1,
    deck1_label: decks.length > 1 ? "Piso Inferior" : "Salão Principal",
    deck2_label: decks.length > 1 ? "Piso Superior" : null,
    seat_map: cells,
  };
}

/**
 * Formata o tempo restante de um hold de 15min em `mm:ss`. Retorna null se expirado.
 */
export function formatHoldCountdown(
  holdExpiresAt?: string | null,
  nowMs: number = Date.now(),
): { label: string; remainingSeconds: number } | null {
  if (!holdExpiresAt) return null;
  const expiresMs = new Date(holdExpiresAt).getTime();
  if (!Number.isFinite(expiresMs)) return null;
  const diffSec = Math.floor((expiresMs - nowMs) / 1000);
  if (diffSec <= 0) return null;
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return {
    label: `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`,
    remainingSeconds: diffSec,
  };
}

/**
 * Avalia o status de validade de um documento (RG/CNH/Passaporte) em relação à data da viagem.
 * Regra ICAO 9303: < 0 dias = expired, < 180 dias (6 meses) = warning_6m, >= 180 dias = valid.
 */
export function computeDocumentValidityStatus(
  documentNumber?: string | null,
  documentExpiryIso?: string | null,
  tripReferenceDateIso?: string | null,
): "missing" | "valid" | "warning_6m" | "expired" {
  if (!documentNumber || !String(documentNumber).trim()) {
    return "missing";
  }
  if (!documentExpiryIso || !String(documentExpiryIso).trim()) {
    return "valid";
  }
  const expMs = Date.parse(String(documentExpiryIso));
  if (!Number.isFinite(expMs)) return "valid";
  const nowMs = Date.now();
  const refMs = tripReferenceDateIso && Number.isFinite(Date.parse(tripReferenceDateIso))
    ? Date.parse(tripReferenceDateIso)
    : nowMs;

  if (expMs < nowMs || expMs < refMs) {
    return "expired";
  }
  const daysAfterTrip = Math.floor((expMs - refMs) / 86_400_000);
  if (daysAfterTrip < 180) {
    return "warning_6m";
  }
  return "valid";
}
