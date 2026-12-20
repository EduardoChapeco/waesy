/**
 * checkin-window-policy.ts — Onda 5 (SPEC-001)
 * Janela de check-in por companhia/trecho/horário local (sem janela universal),
 * consulta prévia se já foi concluído, elegibilidade LATAM auto-check-in,
 * bloqueio de declarações pessoais/escolhas pagas e invalidação em reacomodação.
 */

export type CheckinMonitorStatus =
  | "pending_window"
  | "checked_already_done"
  | "eligible_latam_auto"
  | "requested_manual"
  | "confirmed"
  | "invalidated_by_reaccommodation";

export interface CheckinWindowPolicyResult {
  airlineCode: string;
  windowOpenHoursBeforeDeparture: number;
  windowOpensAtUtc: string;
  isWindowOpen: boolean;
  mustCheckExistingStatusFirst: true;
  latamAutoCheckinEligible: boolean;
  recommendedStatus: CheckinMonitorStatus;
  blockedAutomatedActions: string[];
  notes: string;
}

const AIRLINE_WINDOW_HOURS: Record<string, { domestic: number; international: number; note: string }> = {
  LA: {
    domestic: 48,
    international: 48,
    note: "LATAM pode oferecer check-in automático em reservas elegíveis após confirmação dos dados; consultar status antes de agir.",
  },
  G3: {
    domestic: 48,
    international: 24,
    note: "GOL: janela padrão 48h doméstico / 24h internacional no horário local do trecho.",
  },
  AD: {
    domestic: 72,
    international: 48,
    note: "Azul: janela padrão 72h doméstico / 48h internacional; validar se assento pago é exigido antes de prosseguir.",
  },
};

export function evaluateCheckinWindowPolicy(input: {
  airlineCode: string;
  isInternational: boolean;
  departureAtUtc: string;
  nowUtc?: string;
  alreadyCheckedInByAirline?: boolean;
  passengerDataConfirmedForLatamAuto?: boolean;
  hasAirlineConfirmationEvidence?: boolean;
  requestedAction?: "check_status" | "confirm_auto" | "paid_seat_selection" | "personal_declaration" | "flight_change";
}): CheckinWindowPolicyResult {
  const code = (input.airlineCode || "OTHER").trim().toUpperCase().slice(0, 3);
  const spec = AIRLINE_WINDOW_HOURS[code] || {
    domestic: 24,
    international: 24,
    note: "Companhia sem janela específica mapeada: confirmar regra da tarifa/trecho antes de abrir check-in.",
  };
  const hoursBefore = input.isInternational ? spec.international : spec.domestic;
  const depMs = Date.parse(input.departureAtUtc);
  const nowMs = Date.parse(input.nowUtc || new Date().toISOString());
  const opensMs = depMs - hoursBefore * 60 * 60 * 1000;
  const isWindowOpen = nowMs >= opensMs && nowMs < depMs;

  const blockedAutomatedActions = [
    "personal_declaration",
    "paid_seat_selection",
    "unauthorized_flight_change",
  ];

  const latamAutoCheckinEligible =
    code === "LA" && Boolean(input.passengerDataConfirmedForLatamAuto) && !input.alreadyCheckedInByAirline;

  let recommendedStatus: CheckinMonitorStatus = "pending_window";
  if (input.alreadyCheckedInByAirline && input.hasAirlineConfirmationEvidence) {
    recommendedStatus = "confirmed";
  } else if (input.alreadyCheckedInByAirline) {
    recommendedStatus = "checked_already_done";
  } else if (latamAutoCheckinEligible) {
    recommendedStatus = "eligible_latam_auto";
  } else if (isWindowOpen) {
    recommendedStatus = "requested_manual";
  }

  return {
    airlineCode: code,
    windowOpenHoursBeforeDeparture: hoursBefore,
    windowOpensAtUtc: new Date(opensMs).toISOString(),
    isWindowOpen,
    mustCheckExistingStatusFirst: true,
    latamAutoCheckinEligible,
    recommendedStatus,
    blockedAutomatedActions,
    notes:
      input.requestedAction && blockedAutomatedActions.includes(input.requestedAction)
        ? `Ação "${input.requestedAction}" bloqueada por política: exige ação direta do passageiro ou autorização explícita.`
        : spec.note,
  };
}

export interface CheckinMonitorRecord {
  id: string;
  trip_id: string;
  segment_key: string;
  status: CheckinMonitorStatus;
  invalidated_reason?: string | null;
  invalidated_at?: string | null;
}

/**
 * Invalida todos os acompanhamentos de check-in ainda ativos quando ocorre reacomodação/alteração de voo.
 */
export function buildInvalidatedCheckinMonitors(
  monitors: CheckinMonitorRecord[],
  reason: string,
  nowIso: string = new Date().toISOString(),
): CheckinMonitorRecord[] {
  return monitors.map((m) => {
    if (m.status === "invalidated_by_reaccommodation") return m;
    return {
      ...m,
      status: "invalidated_by_reaccommodation",
      invalidated_reason: reason,
      invalidated_at: nowIso,
    };
  });
}
