export type DepartureStage =
  | 'booked'
  | 'vouchers_ready'
  | 'checkin_48h'
  | 'traveling'
  | 'post_trip'
  | 'completed';

export type DepartureSourceKind = 'trip' | 'operator_sync' | 'group_tour' | 'manual';

export interface DepartureReadinessSignals {
  vouchersCount: number;
  vouchersReleased: boolean;
  visasPendingCount: number;
  unpaidFeesCount: number;
  pendingProceduresCount: number;
  financialOverdueCount: number;
  financialPendingCount: number;
  openIncidentsCount: number;
  openReaccommodationsCount: number;
  passportsExpiringCount: number;
  checkinWindowOpen: boolean;
}

export interface DepartureCardDTO {
  id: string;
  store_id: string;
  trip_id?: string | null;
  group_tour_id?: string | null;
  source_kind?: DepartureSourceKind;
  trip_number?: string | null;
  operator_name?: string | null;
  client_name: string;
  client_phone?: string | null;
  destination: string;
  departure_date: string;
  return_date?: string | null;
  stage: DepartureStage;
  suggested_stage?: DepartureStage | null;
  passengers_count: number;
  seats_total?: number | null;
  notes?: string | null;
  readiness?: DepartureReadinessSignals;
  created_at?: string;
  updated_at?: string;
}

export const DEPARTURE_STAGES: Array<{ id: DepartureStage; label: string; shortLabel: string; color: string; desc: string }> = [
  { id: 'booked', label: '1. Reserva Confirmada', shortLabel: 'Confirmados', color: 'border-slate-500/40 text-slate-600 dark:text-slate-400', desc: 'Aguardando vouchers e emissão' },
  { id: 'vouchers_ready', label: '2. Vouchers Emitidos', shortLabel: 'Vouchers', color: 'border-blue-500/40 text-blue-600 dark:text-blue-400', desc: 'Vouchers enviados ao cliente' },
  { id: 'checkin_48h', label: '3. Check-in Aberto (48h)', shortLabel: 'Check-in 48h', color: 'border-warning/40 text-warning-strong', desc: 'Horário de check-in e assentos' },
  { id: 'traveling', label: '4. Em Viagem (Suporte)', shortLabel: 'Em Viagem', color: 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400', desc: 'Passageiro em trânsito' },
  { id: 'post_trip', label: '5. Pós-Venda & NPS', shortLabel: 'Pós-Venda', color: 'border-purple-500/40 text-purple-600 dark:text-purple-400', desc: 'Coleta de feedback e avaliação' },
];
