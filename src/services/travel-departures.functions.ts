import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { getServerIdentity, assertStoreAccess } from '@/lib/server-access';
import { getServerClient } from '@/lib/supabase';
import type { DepartureCardDTO, DepartureStage, DepartureReadinessSignals } from '@/types/travel-departures';
import {
  computeSuggestedDepartureStage,
  extractFlightMetadataFromTrip,
  extractHotelMetadataFromTrip,
  resolveCheckinLinkFromCode,
  resolveStoreChecklistTemplate,
  upsertDepartureCardForTripServer,
} from './travel-departures-sync.server';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ChecklistCategory =
  | 'documentation' | 'health' | 'insurance' | 'financial'
  | 'logistics' | 'communication' | 'airline' | 'hotel' | 'custom';

export type DocumentType =
  | 'contract' | 'airline_ticket' | 'hotel_voucher' | 'insurance_policy'
  | 'passport_copy' | 'visa_stamp' | 'vaccine_card' | 'invoice'
  | 'transfer_voucher' | 'other';

export interface ChecklistItem {
  id: string;
  store_id: string;
  departure_id: string;
  category: ChecklistCategory;
  label: string;
  notes: string | null;
  is_completed: boolean;
  completed_at: string | null;
  due_days_before: number | null;
  attachment_url: string | null;
  is_required: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface BoardingDocument {
  id: string;
  store_id: string;
  departure_id: string;
  document_type: DocumentType;
  file_url: string;
  file_name: string | null;
  file_size_bytes: number | null;
  mime_type: string | null;
  ocr_status: 'pending' | 'processing' | 'completed' | 'failed' | 'not_applicable';
  ocr_extracted_data: Record<string, any>;
  ocr_confidence: number | null;
  passenger_name: string | null;
  passenger_document: string | null;
  valid_until: string | null;
  issuing_country: string | null;
  booking_reference: string | null;
  created_at: string;
}

export interface DepartureWithChecklist extends DepartureCardDTO {
  airline_code?: string | null;
  flight_number?: string | null;
  airline_locator?: string | null;
  checkin_link?: string | null;
  hotel_name?: string | null;
  hotel_checkin_at?: string | null;
  hotel_checkout_at?: string | null;
  hotel_rules?: string | null;
  destination_city?: string | null;
  destination_type?: 'domestic' | 'international' | 'cruise';
  checklist_completed_pct?: number;
  has_urgent_alert?: boolean;
  alert_message?: string | null;
  checklist_items?: ChecklistItem[];
  documents?: BoardingDocument[];
}

// Default checklist templates by destination type
export const DEFAULT_CHECKLIST_TEMPLATES: Record<string, Array<{ label: string; category: ChecklistCategory; due_days_before: number; is_required: boolean }>> = {
  domestic: [
    { label: 'Documento de identidade válido (RG/CNH)', category: 'documentation', due_days_before: 30, is_required: true },
    { label: 'Voucher de hospedagem enviado ao cliente', category: 'hotel', due_days_before: 7, is_required: true },
    { label: 'Voucher de transfer enviado', category: 'logistics', due_days_before: 3, is_required: false },
    { label: 'Check-in aéreo realizado', category: 'airline', due_days_before: 1, is_required: true },
    { label: 'WhatsApp de boas-vindas enviado', category: 'communication', due_days_before: 2, is_required: true },
    { label: 'Seguro viagem contratado', category: 'insurance', due_days_before: 14, is_required: false },
  ],
  international: [
    { label: 'Passaporte válido (mín. 6 meses após retorno)', category: 'documentation', due_days_before: 90, is_required: true },
    { label: 'Visto obtido e válido', category: 'documentation', due_days_before: 60, is_required: true },
    { label: 'Vacinas exigidas no destino aplicadas', category: 'health', due_days_before: 30, is_required: true },
    { label: 'Seguro viagem internacional contratado', category: 'insurance', due_days_before: 30, is_required: true },
    { label: 'Taxa de entrada/imposto pago (se aplicável)', category: 'financial', due_days_before: 7, is_required: false },
    { label: 'Taxa ambiental/turística paga', category: 'financial', due_days_before: 7, is_required: false },
    { label: 'Cartão de embarque emitido', category: 'airline', due_days_before: 2, is_required: true },
    { label: 'Check-in aéreo online realizado', category: 'airline', due_days_before: 1, is_required: true },
    { label: 'Voucher de hotel enviado ao cliente', category: 'hotel', due_days_before: 7, is_required: true },
    { label: 'Regras do hotel comunicadas (cancelamento, check-in)', category: 'hotel', due_days_before: 7, is_required: true },
    { label: 'Transfer de chegada confirmado', category: 'logistics', due_days_before: 3, is_required: true },
    { label: 'Comunicado de embarque enviado por WhatsApp', category: 'communication', due_days_before: 2, is_required: true },
    { label: 'Contrato assinado pelo cliente', category: 'communication', due_days_before: 30, is_required: true },
  ],
  cruise: [
    { label: 'Passaporte válido', category: 'documentation', due_days_before: 90, is_required: true },
    { label: 'Cartão de embarque do cruzeiro emitido', category: 'airline', due_days_before: 7, is_required: true },
    { label: 'Taxa de embarque portuário paga', category: 'financial', due_days_before: 14, is_required: true },
    { label: 'Seguro viagem marítimo contratado', category: 'insurance', due_days_before: 30, is_required: true },
    { label: 'Voucher de transfer porto→navio confirmado', category: 'logistics', due_days_before: 3, is_required: true },
    { label: 'Cartão de crédito internacional ativado', category: 'financial', due_days_before: 14, is_required: false },
    { label: 'Vacinas para destinos de escala aplicadas', category: 'health', due_days_before: 30, is_required: false },
    { label: 'Programa de bordo enviado ao cliente', category: 'communication', due_days_before: 7, is_required: true },
  ],
};

// Airline check-in links
export const AIRLINE_CHECKIN_LINKS: Record<string, string> = {
  LA: 'https://www.latam.com/pt_br/fale-conosco/check-in/',
  JJ: 'https://www.latam.com/pt_br/fale-conosco/check-in/',
  LATAM: 'https://www.latam.com/pt_br/fale-conosco/check-in/',
  G3: 'https://www.gol.com.br/voos/checkin',
  GL: 'https://www.gol.com.br/voos/checkin',
  GOL: 'https://www.gol.com.br/voos/checkin',
  AD: 'https://www.azul.com.br/checkin',
  AZU: 'https://www.azul.com.br/checkin',
  AZUL: 'https://www.azul.com.br/checkin',
  AA: 'https://www.aa.com/reservation/webCheckInViewReservationsAccess.do',
  AMERICAN: 'https://www.aa.com/reservation/webCheckInViewReservationsAccess.do',
  UA: 'https://www.united.com/en/us/checkin',
  UNITED: 'https://www.united.com/en/us/checkin',
  DL: 'https://www.delta.com/us/en/check-in/overview',
  DELTA: 'https://www.delta.com/us/en/check-in/overview',
  IB: 'https://www.iberia.com/en/check-in/',
  IBERIA: 'https://www.iberia.com/en/check-in/',
  TP: 'https://www.tapair.com/pt/check-in',
  TAP: 'https://www.tapair.com/pt/check-in',
  AF: 'https://wwws.airfrance.com/en/check-in',
  AIRFRANCE: 'https://wwws.airfrance.com/en/check-in',
  KL: 'https://www.klm.com/travel/pt_pt/fly/check_in/index.htm',
  KLM: 'https://www.klm.com/travel/pt_pt/fly/check_in/index.htm',
  CM: 'https://checkin.si.amadeus.net/static/PRD/CM/',
  COPA: 'https://checkin.si.amadeus.net/static/PRD/CM/',
  EK: 'https://www.emirates.com/br/portuguese/manage-booking/online-check-in/',
  EMIRATES: 'https://www.emirates.com/br/portuguese/manage-booking/online-check-in/',
  QR: 'https://www.qatarairways.com/pt-br/check-in.html',
  QATAR: 'https://www.qatarairways.com/pt-br/check-in.html',
  AV: 'https://www.avianca.com/br/pt/experiencia-de-viagem/check-in-online/',
  AVIANCA: 'https://www.avianca.com/br/pt/experiencia-de-viagem/check-in-online/',
  AR: 'https://www.aerolineas.com.ar/check-in',
  UX: 'https://www.aireuropa.com/br/pt/aea/check-in-online.html',
  BA: 'https://www.britishairways.com/travel/olcilandingpage/public/en_br',
  LH: 'https://www.lufthansa.com/br/pt/online-check-in',
};

export function resolveAirlineCheckinUrl(input?: string | null): string | null {
  if (!input || !input.trim()) return null;
  const raw = input.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (AIRLINE_CHECKIN_LINKS[raw]) {
    return AIRLINE_CHECKIN_LINKS[raw];
  }
  for (const [key, url] of Object.entries(AIRLINE_CHECKIN_LINKS)) {
    if (raw.includes(key) || key.includes(raw)) {
      return url;
    }
  }
  return null;
}

export interface DeparturePortalExtraFee {
  id: string;
  title: string;
  amount_text?: string | null;
  payment_timing?: string | null;
  official_url?: string | null;
  status: 'pendente' | 'pago' | 'nao_pago' | 'cortesia';
  enabled: boolean;
  airport_iata?: string | null;
  deadline?: string | null;
  notes?: string | null;
}

export interface DeparturePortalProcedure {
  id: string;
  title: string;
  category?: string | null;
  status: 'pendente' | 'em_analise' | 'concluido' | 'visto_emitido';
  enabled: boolean;
  deadline?: string | null;
  official_url?: string | null;
  instructions?: string | null;
  proof_url?: string | null;
}

export interface DepartureTripContext {
  tripId: string;
  tripNumber: string | null;
  operatorName: string | null;
  portalToken: string | null;
  status: string | null;
  passengers: Array<{
    id: string;
    full_name: string;
    document?: string | null;
    document_type?: string | null;
    document_expiry?: string | null;
    phone?: string | null;
    is_lead_passenger?: boolean;
    passportWarning?: 'expired' | 'expiring_soon' | null;
  }>;
  flights: any[];
  hotels: any[];
  confirmationItems: Array<{
    id: string;
    item_type: string;
    provider_name: string;
    locator_code: string;
    status: string;
    service_date?: string | null;
  }>;
  vouchers: Array<{
    id: string;
    title?: string | null;
    voucher_code?: string | null;
    voucher_type?: string | null;
    public_token?: string | null;
    status?: string | null;
    pdf_url?: string | null;
  }>;
  officialDocuments: Array<{
    id: string;
    title: string;
    document_type?: string | null;
    file_url: string;
    created_at?: string;
  }>;
  visas: Array<{
    id: string;
    client_name: string;
    country: string;
    status: string;
  }>;
  extraFees: DeparturePortalExtraFee[];
  requiredProcedures: DeparturePortalProcedure[];
  financialSummary: {
    totalCents: number;
    overdueCount: number;
    pendingCount: number;
    paidCount: number;
  };
  openIncidentsCount: number;
}

export interface DepartureDetailResponse {
  departure: DepartureWithChecklist;
  checklist: ChecklistItem[];
  documents: BoardingDocument[];
  tripContext: DepartureTripContext | null;
}

function evaluatePassportWarning(
  documentExpiry?: string | null,
  departureDate?: string | null,
): 'expired' | 'expiring_soon' | null {
  if (!documentExpiry) return null;
  const expMs = new Date(documentExpiry).getTime();
  if (!Number.isFinite(expMs)) return null;
  const refMs = departureDate ? new Date(departureDate).getTime() : Date.now();
  const baseMs = Number.isFinite(refMs) ? refMs : Date.now();
  if (expMs <= baseMs) return 'expired';
  const sixMonthsMs = 180 * 24 * 60 * 60 * 1000;
  if (expMs - baseMs < sixMonthsMs) return 'expiring_soon';
  return null;
}

// ---------------------------------------------------------------------------
// Server Functions
// ---------------------------------------------------------------------------

export const listDepartureCards = createServerFn({ method: 'GET' })
  .validator(z.object({ store_id: z.string().uuid().optional() }).optional())
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);
    const storeId = data?.store_id || identity.store_id;
    if (!storeId || (storeId !== identity.store_id && identity.role !== 'platform_admin')) {
      throw new Error('Acesso não autorizado para esta organização.');
    }

    const db = getServerClient();

    const [
      kanbanRes,
      tripsRes,
      groupToursRes,
      tourismVouchersRes,
      travelVouchersRes,
      visasRes,
      boletosRes,
      incidentsRes,
      reaccRes,
      paxRes,
    ] = await Promise.all([
      db.from('travel_departures_kanban').select('*').eq('store_id', storeId).order('departure_date', { ascending: true }),
      db
        .from('tourism_trips')
        .select('id, trip_number, title, destination_city, travel_start_date, travel_end_date, adults_count, children_count, status, client_name, client_whatsapp, operator_name, flights, hotels, portal_content, notes, created_at')
        .eq('store_id', storeId)
        .neq('status', 'cancelled')
        .order('travel_start_date', { ascending: true })
        .limit(250),
      db
        .from('tourism_experiences')
        .select('id, title, destination, destination_city, departure_date, return_date, total_seats, available_seats, seats, status, transport_mode, notes')
        .eq('store_id', storeId)
        .eq('category', 'group_tour')
        .neq('status', 'cancelled')
        .order('departure_date', { ascending: true })
        .limit(100),
      db.from('tourism_vouchers').select('id, trip_id, voucher_code, voucher_type').eq('store_id', storeId).limit(500),
      db.from('travel_vouchers').select('id, trip_id, status').eq('store_id', storeId).limit(500),
      db.from('travel_visas').select('id, client_name, country, status, notes').eq('store_id', storeId).limit(300),
      db.from('travel_trip_installment_boletos').select('id, trip_id, status, due_date').eq('store_id', storeId).limit(500),
      db.from('tourism_incident_tickets').select('id, trip_id, status').eq('store_id', storeId).neq('status', 'resolved').neq('status', 'closed').limit(300),
      db.from('travel_flight_change_cases').select('id, trip_id, workflow_status').eq('store_id', storeId).neq('workflow_status', 'closed').neq('workflow_status', 'rebooking_confirmed').limit(200),
      db.from('trip_passengers').select('id, trip_id, full_name, document_expiry').eq('store_id', storeId).limit(800),
    ]);

    if (kanbanRes.error) throw new Error('Erro ao listar kanban de embarques: ' + kanbanRes.error.message);

    let kanbanRows = (kanbanRes.data || []) as any[];
    const trips = (tripsRes.data || []) as any[];
    const groupTours = (groupToursRes.data || []) as any[];
    const tourismVouchers = (tourismVouchersRes.data || []) as any[];
    const travelVouchers = (travelVouchersRes.data || []) as any[];
    const visas = (visasRes.data || []) as any[];
    const boletos = (boletosRes.data || []) as any[];
    const incidents = (incidentsRes.data || []) as any[];
    const reaccs = (reaccRes.data || []) as any[];
    const passengers = (paxRes.data || []) as any[];

    const linkedTripIds = new Set(kanbanRows.map((r) => r.trip_id).filter(Boolean));
    const missingTrips = trips.filter((t) => {
      if (!t?.id || !t?.travel_start_date) return false;
      if (linkedTripIds.has(t.id)) return false;
      const tClient = String(t.client_name || '').trim().toLowerCase();
      const tDep = String(t.travel_start_date).slice(0, 10);
      const legacyMatch = kanbanRows.find(
        (r) => !r.trip_id && String(r.client_name || '').trim().toLowerCase() === tClient && String(r.departure_date || '').slice(0, 10) === tDep,
      );
      return !legacyMatch;
    });

    if (missingTrips.length > 0) {
      await Promise.all(
        missingTrips.slice(0, 25).map((t) =>
          upsertDepartureCardForTripServer(db, {
            storeId,
            tripId: t.id,
            clientName: t.client_name || t.title || 'Passageiro',
            clientPhone: t.client_whatsapp || null,
            destination: t.destination_city || t.title || 'Destino',
            departureDate: t.travel_start_date,
            returnDate: t.travel_end_date || null,
            passengersCount: Math.max(1, Number(t.adults_count || 0) + Number(t.children_count || 0)),
            flights: t.flights,
            hotels: t.hotels,
            notes: t.notes || null,
            seedChecklistIfMissing: true,
          }).catch(() => null),
        ),
      );

      const { data: refreshed } = await db
        .from('travel_departures_kanban')
        .select('*')
        .eq('store_id', storeId)
        .order('departure_date', { ascending: true });
      if (refreshed) kanbanRows = refreshed as any[];
    }

    const tripById = new Map<string, any>();
    for (const t of trips) {
      if (t?.id) tripById.set(t.id, t);
    }

    const nowMs = Date.now();
    const todayIso = new Date(nowMs).toISOString().slice(0, 10);

    const enrichedCards: DepartureWithChecklist[] = kanbanRows.map((row) => {
      let linkedTrip = row.trip_id ? tripById.get(row.trip_id) : null;
      if (!linkedTrip) {
        const rClient = String(row.client_name || '').trim().toLowerCase();
        const rDep = String(row.departure_date || '').slice(0, 10);
        linkedTrip = trips.find(
          (t) =>
            String(t.client_name || '').trim().toLowerCase() === rClient &&
            String(t.travel_start_date || '').slice(0, 10) === rDep,
        );
      }

      const resolvedTripId = row.trip_id || linkedTrip?.id || null;
      const flightMeta = linkedTrip ? extractFlightMetadataFromTrip(linkedTrip.flights) : { airlineCode: null, flightNumber: null, airlineLocator: null };
      const hotelMeta = linkedTrip ? extractHotelMetadataFromTrip(linkedTrip.hotels) : { hotelName: null, hotelCheckinAt: null, hotelCheckoutAt: null };

      const tripTourismVouchers = resolvedTripId ? tourismVouchers.filter((v) => v.trip_id === resolvedTripId) : [];
      const tripTravelVouchers = resolvedTripId ? travelVouchers.filter((v) => v.trip_id === resolvedTripId) : [];
      const vouchersCount = tripTourismVouchers.length + tripTravelVouchers.length;
      const vouchersReleased =
        tripTravelVouchers.some((v) => v.status === 'released_to_traveler' || v.status === 'issued') ||
        tripTourismVouchers.length > 0;

      const clientLower = String(row.client_name || '').trim().toLowerCase();
      const tripPax = resolvedTripId ? passengers.filter((p) => p.trip_id === resolvedTripId) : [];
      const paxNames = new Set(tripPax.map((p) => String(p.full_name || '').trim().toLowerCase()).filter(Boolean));
      if (clientLower) paxNames.add(clientLower);

      const matchedVisas = visas.filter((v) => {
        const vName = String(v.client_name || '').trim().toLowerCase();
        const vNotes = String(v.notes || '');
        return (
          (linkedTrip?.trip_number && vNotes.includes(linkedTrip.trip_number)) ||
          (resolvedTripId && vNotes.includes(resolvedTripId)) ||
          (vName && paxNames.has(vName))
        );
      });
      const visasPendingCount = matchedVisas.filter((v) => v.status !== 'aprovado' && v.status !== 'approved').length;

      const tripBoletos = resolvedTripId ? boletos.filter((b) => b.trip_id === resolvedTripId) : [];
      const financialOverdueCount = tripBoletos.filter(
        (b) => b.status === 'overdue' || (b.status === 'pending' && b.due_date && String(b.due_date).slice(0, 10) < todayIso),
      ).length;
      const financialPendingCount = tripBoletos.filter((b) => b.status === 'pending').length;

      const openIncidentsCount = resolvedTripId ? incidents.filter((i) => i.trip_id === resolvedTripId).length : 0;
      const openReaccommodationsCount = resolvedTripId ? reaccs.filter((r) => r.trip_id === resolvedTripId).length : 0;
      const passportsExpiringCount = tripPax.filter((p) => evaluatePassportWarning(p.document_expiry, row.departure_date) !== null).length;

      const hoursUntilDep = row.departure_date
        ? (new Date(row.departure_date).getTime() - nowMs) / (1000 * 60 * 60)
        : 9999;
      const checkinWindowOpen = hoursUntilDep <= 48 && hoursUntilDep >= -6;

      const portalContent =
        linkedTrip?.portal_content && typeof linkedTrip.portal_content === 'object'
          ? linkedTrip.portal_content
          : {};
      const portalFees = Array.isArray(portalContent.extra_fees) ? portalContent.extra_fees : [];
      const unpaidFeesCount = portalFees.filter((f: any) => {
        if (f?.enabled === false) return false;
        const st = String(f?.status || 'pendente').toLowerCase();
        return st === 'pendente' || st === 'nao_pago' || st === 'unpaid';
      }).length;

      const portalProcs = Array.isArray(portalContent.required_procedures) ? portalContent.required_procedures : [];
      const pendingProceduresCount = portalProcs.filter((p: any) => {
        if (p?.enabled === false) return false;
        const st = String(p?.status || 'pendente').toLowerCase();
        return st === 'pendente' || st === 'em_analise';
      }).length;

      const readiness: DepartureReadinessSignals = {
        vouchersCount,
        vouchersReleased,
        visasPendingCount,
        unpaidFeesCount,
        pendingProceduresCount,
        financialOverdueCount,
        financialPendingCount,
        openIncidentsCount,
        openReaccommodationsCount,
        passportsExpiringCount,
        checkinWindowOpen,
      };

      const currentStage = (row.stage || 'booked') as DepartureStage;
      const suggestedStage = computeSuggestedDepartureStage({
        currentStage,
        departureDate: row.departure_date,
        returnDate: row.return_date || linkedTrip?.travel_end_date || null,
        vouchersCount,
        vouchersReleased,
        nowMs,
      });

      const resolvedAirlineCode = row.airline_code || flightMeta.airlineCode || null;
      const sourceKind = linkedTrip?.operator_name
        ? 'operator_sync'
        : resolvedTripId
          ? 'trip'
          : 'manual';

      return {
        ...row,
        trip_id: resolvedTripId,
        trip_number: linkedTrip?.trip_number || null,
        operator_name: linkedTrip?.operator_name || null,
        source_kind: sourceKind,
        airline_code: resolvedAirlineCode,
        flight_number: row.flight_number || flightMeta.flightNumber || null,
        airline_locator: row.airline_locator || flightMeta.airlineLocator || null,
        checkin_link: row.checkin_link || resolveCheckinLinkFromCode(resolvedAirlineCode),
        hotel_name: row.hotel_name || hotelMeta.hotelName || null,
        return_date: row.return_date || linkedTrip?.travel_end_date || null,
        destination_city: row.destination,
        suggested_stage: suggestedStage !== currentStage ? suggestedStage : null,
        has_urgent_alert:
          Boolean(row.has_urgent_alert) ||
          financialOverdueCount > 0 ||
          openIncidentsCount > 0 ||
          openReaccommodationsCount > 0 ||
          passportsExpiringCount > 0 ||
          visasPendingCount > 0 ||
          unpaidFeesCount > 0 ||
          pendingProceduresCount > 0,
        readiness,
      } as DepartureWithChecklist;
    });

    const groupCards: DepartureWithChecklist[] = groupTours
      .filter((g) => Boolean(g?.departure_date))
      .map((g) => {
        const seatsArr = Array.isArray(g.seats) ? g.seats : [];
        const reservedSeats = seatsArr.filter((s: any) => s?.status === 'reserved').length;
        const totalSeats = Number(g.total_seats || seatsArr.length || 0);
        const depIso = String(g.departure_date).length === 10 ? `${g.departure_date}T06:00:00Z` : String(g.departure_date);
        const retIso = g.return_date
          ? String(g.return_date).length === 10
            ? `${g.return_date}T20:00:00Z`
            : String(g.return_date)
          : null;
        const suggestedStage = computeSuggestedDepartureStage({
          currentStage: 'booked',
          departureDate: depIso,
          returnDate: retIso,
          vouchersCount: reservedSeats > 0 ? 1 : 0,
          vouchersReleased: g.status === 'confirmed' || g.status === 'closed',
          nowMs,
        });
        const hoursUntilDep = (new Date(depIso).getTime() - nowMs) / (1000 * 60 * 60);

        return {
          id: `group:${g.id}`,
          store_id: storeId,
          trip_id: null,
          group_tour_id: g.id,
          source_kind: 'group_tour',
          client_name: g.title || 'Excursão em Grupo',
          client_phone: null,
          destination: g.destination_city || g.destination || 'Destino',
          destination_city: g.destination_city || g.destination || 'Destino',
          departure_date: depIso,
          return_date: retIso,
          stage: suggestedStage,
          suggested_stage: null,
          passengers_count: reservedSeats,
          seats_total: totalSeats,
          destination_type: g.transport_mode === 'cruise' ? 'cruise' : 'domestic',
          checklist_completed_pct: totalSeats > 0 ? Math.round((reservedSeats / totalSeats) * 100) : 0,
          notes: g.notes || null,
          readiness: {
            vouchersCount: reservedSeats,
            vouchersReleased: g.status === 'confirmed' || g.status === 'closed',
            visasPendingCount: 0,
            unpaidFeesCount: 0,
            pendingProceduresCount: 0,
            financialOverdueCount: 0,
            financialPendingCount: 0,
            openIncidentsCount: 0,
            openReaccommodationsCount: 0,
            passportsExpiringCount: 0,
            checkinWindowOpen: hoursUntilDep <= 48 && hoursUntilDep >= -6,
          },
        } as DepartureWithChecklist;
      });

    return [...enrichedCards, ...groupCards].sort(
      (a, b) => new Date(a.departure_date).getTime() - new Date(b.departure_date).getTime(),
    );
  });

export const syncAllTripsToDepartures = createServerFn({ method: 'POST' })
  .validator(z.object({ store_id: z.string().uuid().optional() }).optional())
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data?.store_id || identity.store_id;
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const { data: trips, error } = await db
      .from('tourism_trips')
      .select('id, title, destination_city, travel_start_date, travel_end_date, adults_count, children_count, status, client_name, client_whatsapp, flights, hotels, notes')
      .eq('store_id', storeId)
      .neq('status', 'cancelled')
      .limit(200);

    if (error) throw new Error('Erro ao buscar viagens para sincronizar: ' + error.message);

    let createdCount = 0;
    let updatedCount = 0;

    for (const t of (trips || []) as any[]) {
      if (!t?.travel_start_date) continue;
      const res = await upsertDepartureCardForTripServer(db, {
        storeId: storeId!,
        tripId: t.id,
        clientName: t.client_name || t.title || 'Passageiro',
        clientPhone: t.client_whatsapp || null,
        destination: t.destination_city || t.title || 'Destino',
        departureDate: t.travel_start_date,
        returnDate: t.travel_end_date || null,
        passengersCount: Math.max(1, Number(t.adults_count || 0) + Number(t.children_count || 0)),
        flights: t.flights,
        hotels: t.hotels,
        notes: t.notes || null,
        seedChecklistIfMissing: true,
      });
      if (res.created) createdCount += 1;
      else if (res.departureId) updatedCount += 1;
    }

    return { success: true, createdCount, updatedCount };
  });

export const getDepartureWithChecklist = createServerFn({ method: 'GET' })
  .validator(z.object({ departure_id: z.string().uuid() }))
  .handler(async ({ data }): Promise<DepartureDetailResponse> => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const db = getServerClient();

    const [{ data: departure, error: dErr }, { data: checklistRaw, error: cErr }, { data: docs, error: docErr }] =
      await Promise.all([
        db.from('travel_departures_kanban').select('*').eq('id', data.departure_id).single(),
        db.from('boarding_checklist_items').select('*').eq('departure_id', data.departure_id).order('sort_order'),
        db.from('boarding_documents').select('*').eq('departure_id', data.departure_id).order('created_at'),
      ]);

    if (dErr || !departure) throw new Error('Embarque não encontrado.');
    if (departure.store_id !== identity.store_id && identity.role !== 'platform_admin') {
      throw new Error('Acesso não autorizado para este embarque.');
    }
    if (cErr) throw new Error('Erro ao carregar checklist: ' + cErr.message);
    if (docErr) throw new Error('Erro ao carregar documentos: ' + docErr.message);

    let checklist = (checklistRaw || []) as ChecklistItem[];

    if (checklist.length === 0) {
      const destType = (departure.destination_type || 'domestic') as 'domestic' | 'international' | 'cruise';
      const template = await resolveStoreChecklistTemplate(db, departure.store_id, destType);
      const rows = template.map((item, idx) => ({
        store_id: departure.store_id,
        departure_id: departure.id,
        category: item.category,
        label: item.label,
        due_days_before: item.due_days_before,
        is_required: item.is_required,
        sort_order: idx,
        is_completed: false,
      }));
      const { data: seeded } = await db.from('boarding_checklist_items').insert(rows).select('*');
      if (seeded) checklist = seeded as ChecklistItem[];
    }

    let linkedTrip: any = null;
    if (departure.trip_id) {
      const { data: tripRow } = await db
        .from('tourism_trips')
        .select('*')
        .eq('id', departure.trip_id)
        .eq('store_id', departure.store_id)
        .maybeSingle();
      linkedTrip = tripRow || null;
    } else if (departure.client_name) {
      const depPrefix = String(departure.departure_date || '').slice(0, 10);
      const { data: tripCandidates } = await db
        .from('tourism_trips')
        .select('*')
        .eq('store_id', departure.store_id)
        .ilike('client_name', departure.client_name)
        .limit(5);
      linkedTrip =
        (tripCandidates || []).find((t: any) => String(t.travel_start_date || '').slice(0, 10) === depPrefix) || null;
      if (linkedTrip?.id) {
        await db
          .from('travel_departures_kanban')
          .update({ trip_id: linkedTrip.id })
          .eq('id', departure.id)
          .eq('store_id', departure.store_id);
      }
    }

    let tripContext: DepartureTripContext | null = null;
    if (linkedTrip?.id) {
      const [paxRes, confRes, tVouchersRes, v2VouchersRes, offDocsRes, visasRes, boletosRes, incRes] =
        await Promise.all([
          db.from('trip_passengers').select('*').eq('store_id', departure.store_id).eq('trip_id', linkedTrip.id),
          db.from('trip_confirmation_items').select('*').eq('store_id', departure.store_id).eq('trip_id', linkedTrip.id).order('service_date', { ascending: true }),
          db.from('tourism_vouchers').select('id, voucher_code, voucher_type, public_token, pdf_url').eq('store_id', departure.store_id).eq('trip_id', linkedTrip.id),
          db.from('travel_vouchers').select('id, title, voucher_number, voucher_type, status').eq('store_id', departure.store_id).eq('trip_id', linkedTrip.id),
          db.from('travel_trip_official_documents').select('id, title, document_type, file_url, created_at').eq('store_id', departure.store_id).eq('trip_id', linkedTrip.id),
          db.from('travel_visas').select('id, client_name, country, status, notes').eq('store_id', departure.store_id).limit(100),
          db.from('travel_trip_installment_boletos').select('id, status, due_date, amount_cents').eq('store_id', departure.store_id).eq('trip_id', linkedTrip.id),
          db.from('tourism_incident_tickets').select('id, status').eq('store_id', departure.store_id).eq('trip_id', linkedTrip.id).neq('status', 'resolved').neq('status', 'closed'),
        ]);

      const todayIso = new Date().toISOString().slice(0, 10);
      const paxList = (paxRes.data || []).map((p: any) => ({
        id: p.id,
        full_name: p.full_name,
        document: p.document || null,
        document_type: p.document_type || null,
        document_expiry: p.document_expiry || null,
        phone: p.phone || null,
        is_lead_passenger: Boolean(p.is_lead_passenger),
        passportWarning: evaluatePassportWarning(p.document_expiry, departure.departure_date),
      }));

      const paxNames = new Set(paxList.map((p: any) => String(p.full_name || '').trim().toLowerCase()));
      paxNames.add(String(departure.client_name || '').trim().toLowerCase());

      const matchedVisas = (visasRes.data || []).filter((v: any) => {
        const vName = String(v.client_name || '').trim().toLowerCase();
        const vNotes = String(v.notes || '');
        return (
          (linkedTrip.trip_number && vNotes.includes(linkedTrip.trip_number)) ||
          vNotes.includes(linkedTrip.id) ||
          (vName && paxNames.has(vName))
        );
      });

      const boletosList = (boletosRes.data || []) as any[];
      const overdueCount = boletosList.filter(
        (b) => b.status === 'overdue' || (b.status === 'pending' && b.due_date && String(b.due_date).slice(0, 10) < todayIso),
      ).length;
      const pendingCount = boletosList.filter((b) => b.status === 'pending').length;
      const paidCount = boletosList.filter((b) => b.status === 'reconciled' || b.status === 'paid').length;

      const unifiedVouchers = [
        ...(tVouchersRes.data || []).map((v: any) => ({
          id: v.id,
          title: `Voucher ${v.voucher_code || ''}`.trim(),
          voucher_code: v.voucher_code || null,
          voucher_type: v.voucher_type || 'general',
          public_token: v.public_token || null,
          status: 'issued',
          pdf_url: v.pdf_url || null,
        })),
        ...(v2VouchersRes.data || []).map((v: any) => ({
          id: v.id,
          title: v.title || v.voucher_number || 'Voucher',
          voucher_code: v.voucher_number || null,
          voucher_type: v.voucher_type || 'general',
          public_token: null,
          status: v.status || 'issued',
          pdf_url: null,
        })),
      ];

      const portalContent =
        linkedTrip.portal_content && typeof linkedTrip.portal_content === 'object'
          ? linkedTrip.portal_content
          : {};

      const rawExtraFees = Array.isArray(portalContent.extra_fees) ? portalContent.extra_fees : [];
      const extraFees: DeparturePortalExtraFee[] = rawExtraFees.map((f: any, idx: number) => {
        const rawStatus = String(f?.status || 'pendente').toLowerCase();
        const status: DeparturePortalExtraFee['status'] =
          rawStatus === 'pago' || rawStatus === 'paid' || rawStatus === 'concluido'
            ? 'pago'
            : rawStatus === 'nao_pago' || rawStatus === 'unpaid'
              ? 'nao_pago'
              : rawStatus === 'cortesia' || rawStatus === 'courtesy'
                ? 'cortesia'
                : 'pendente';
        return {
          id: String(f?.id || `fee-${idx + 1}`),
          title: String(f?.title || f?.name || 'Taxa de destino'),
          amount_text: f?.amount_text || f?.approximateEstimateText || f?.estimate_text || null,
          payment_timing: f?.payment_timing || f?.paymentTiming || null,
          official_url: f?.official_url || f?.externalUrl || null,
          status,
          enabled: f?.enabled !== false,
          airport_iata: f?.airport_iata || f?.airportIata || null,
          deadline: f?.deadline || f?.suggestedDeadlineDate || null,
          notes: f?.notes || f?.summary || null,
        };
      });

      const rawProcs = Array.isArray(portalContent.required_procedures) ? portalContent.required_procedures : [];
      const requiredProcedures: DeparturePortalProcedure[] = rawProcs.map((p: any, idx: number) => {
        const rawStatus = String(p?.status || 'pendente').toLowerCase();
        const status: DeparturePortalProcedure['status'] =
          rawStatus === 'concluido' || rawStatus === 'completed'
            ? 'concluido'
            : rawStatus === 'visto_emitido'
              ? 'visto_emitido'
              : rawStatus === 'em_analise'
                ? 'em_analise'
                : 'pendente';
        return {
          id: String(p?.id || `proc-${idx + 1}`),
          title: String(p?.title || 'Documento obrigatório'),
          category: p?.category || 'document',
          status,
          enabled: p?.enabled !== false,
          deadline: p?.deadline || null,
          official_url: p?.official_url || null,
          instructions: p?.instructions || null,
          proof_url: p?.proof_url || null,
        };
      });

      tripContext = {
        tripId: linkedTrip.id,
        tripNumber: linkedTrip.trip_number || null,
        operatorName: linkedTrip.operator_name || null,
        portalToken: portalContent.public_token || linkedTrip.portal_access_token || linkedTrip.portal_token || null,
        status: linkedTrip.status || null,
        passengers: paxList,
        flights: Array.isArray(linkedTrip.flights) ? linkedTrip.flights : [],
        hotels: Array.isArray(linkedTrip.hotels) ? linkedTrip.hotels : [],
        confirmationItems: (confRes.data || []) as any[],
        vouchers: unifiedVouchers,
        officialDocuments: (offDocsRes.data || []) as any[],
        visas: matchedVisas.map((v: any) => ({
          id: v.id,
          client_name: v.client_name,
          country: v.country,
          status: v.status,
        })),
        extraFees,
        requiredProcedures,
        financialSummary: {
          totalCents: Number(linkedTrip.total_cents || 0),
          overdueCount,
          pendingCount,
          paidCount,
        },
        openIncidentsCount: (incRes.data || []).length,
      };
    }

    const flightMeta = linkedTrip ? extractFlightMetadataFromTrip(linkedTrip.flights, tripContext?.confirmationItems) : { airlineCode: null, flightNumber: null, airlineLocator: null };
    const hotelMeta = linkedTrip ? extractHotelMetadataFromTrip(linkedTrip.hotels, tripContext?.confirmationItems) : { hotelName: null, hotelCheckinAt: null, hotelCheckoutAt: null };
    const resolvedAirlineCode = departure.airline_code || flightMeta.airlineCode || null;

    const enrichedDeparture: DepartureWithChecklist = {
      ...(departure as DepartureWithChecklist),
      trip_id: linkedTrip?.id || departure.trip_id || null,
      trip_number: linkedTrip?.trip_number || null,
      operator_name: linkedTrip?.operator_name || null,
      destination_city: departure.destination,
      airline_code: resolvedAirlineCode,
      flight_number: departure.flight_number || flightMeta.flightNumber || null,
      airline_locator: departure.airline_locator || flightMeta.airlineLocator || null,
      checkin_link: departure.checkin_link || resolveCheckinLinkFromCode(resolvedAirlineCode),
      hotel_name: departure.hotel_name || hotelMeta.hotelName || null,
      checklist_items: checklist,
      documents: (docs || []) as BoardingDocument[],
    };

    return {
      departure: enrichedDeparture,
      checklist,
      documents: (docs || []) as BoardingDocument[],
      tripContext,
    };
  });

export const createDepartureCard = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      store_id: z.string().uuid().optional(),
      trip_id: z.string().uuid().optional().nullable(),
      client_name: z.string().min(2),
      client_phone: z.string().optional().nullable(),
      destination: z.string().min(2),
      departure_date: z.string(),
      return_date: z.string().optional().nullable(),
      passengers_count: z.number().int().min(1).default(1),
      notes: z.string().optional().nullable(),
      airline_code: z.string().max(3).optional().nullable(),
      flight_number: z.string().optional().nullable(),
      airline_locator: z.string().optional().nullable(),
      hotel_name: z.string().optional().nullable(),
      destination_type: z.enum(['domestic', 'international', 'cruise']).default('domestic'),
      apply_default_checklist: z.boolean().default(true),
    })
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data.store_id || identity.store_id;
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();

    // Generate check-in link if airline known
    const checkinLink = data.airline_code
      ? AIRLINE_CHECKIN_LINKS[data.airline_code.toUpperCase()] || null
      : null;

    // 1. Create departure card
    const { data: row, error } = await db
      .from('travel_departures_kanban')
      .insert({
        store_id: storeId,
        ...(data.trip_id ? { trip_id: data.trip_id } : {}),
        client_name: data.client_name,
        client_phone: data.client_phone || null,
        destination: data.destination,
        departure_date: data.departure_date,
        return_date: data.return_date || null,
        stage: 'booked',
        passengers_count: data.passengers_count || 1,
        notes: data.notes || null,
        airline_code: data.airline_code?.toUpperCase() || null,
        flight_number: data.flight_number || null,
        airline_locator: data.airline_locator?.toUpperCase() || null,
        checkin_link: checkinLink,
        hotel_name: data.hotel_name || null,
        destination_type: data.destination_type || 'domestic',
      })
      .select('*')
      .single();

    if (error) throw new Error('Erro ao criar cartão de embarque: ' + error.message);

    // 2. Apply default checklist if requested
    if (data.apply_default_checklist) {
      const destType = (data.destination_type || 'domestic') as 'domestic' | 'international' | 'cruise';
      const template = await resolveStoreChecklistTemplate(db, storeId!, destType);
      if (template.length > 0) {
        const checklistRows = template.map((item, idx) => ({
          store_id: storeId!,
          departure_id: row.id,
          category: item.category,
          label: item.label,
          due_days_before: item.due_days_before,
          is_required: item.is_required,
          sort_order: idx,
          is_completed: false,
        }));
        await db.from('boarding_checklist_items').insert(checklistRows);
      }
    }

    return row as DepartureWithChecklist;
  });

export const updateDepartureStage = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      id: z.string().uuid(),
      stage: z.enum(['booked', 'vouchers_ready', 'checkin_48h', 'traveling', 'post_trip', 'completed']),
    })
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const db = getServerClient();
    const { data: existing } = await db
      .from('travel_departures_kanban')
      .select('id, store_id')
      .eq('id', data.id)
      .maybeSingle();

    if (!existing) throw new Error('Embarque não encontrado.');
    if (existing.store_id !== identity.store_id && identity.role !== 'platform_admin') {
      throw new Error('Acesso não autorizado para este embarque.');
    }

    const { data: row, error } = await db
      .from('travel_departures_kanban')
      .update({ stage: data.stage, updated_at: new Date().toISOString() })
      .eq('id', data.id)
      .eq('store_id', existing.store_id)
      .select('*')
      .single();

    if (error) throw new Error('Erro ao atualizar estágio: ' + error.message);
    return row as DepartureWithChecklist;
  });

export const updateDepartureDetails = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      id: z.string().uuid(),
      airline_code: z.string().optional().nullable(),
      flight_number: z.string().optional().nullable(),
      airline_locator: z.string().optional().nullable(),
      hotel_name: z.string().optional().nullable(),
      hotel_checkin_at: z.string().optional().nullable(),
      hotel_checkout_at: z.string().optional().nullable(),
      hotel_rules: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
    })
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const db = getServerClient();
    const { data: existing } = await db
      .from('travel_departures_kanban')
      .select('id, store_id')
      .eq('id', data.id)
      .maybeSingle();

    if (!existing) throw new Error('Embarque não encontrado.');
    if (existing.store_id !== identity.store_id && identity.role !== 'platform_admin') {
      throw new Error('Acesso não autorizado para este embarque.');
    }

    const airlineCode = data.airline_code?.toUpperCase() || null;
    const checkinLink = airlineCode ? AIRLINE_CHECKIN_LINKS[airlineCode] || null : null;

    const updatePayload: Record<string, any> = {
      airline_code: airlineCode,
      flight_number: data.flight_number || null,
      airline_locator: data.airline_locator?.toUpperCase() || null,
      checkin_link: checkinLink,
      hotel_name: data.hotel_name || null,
      hotel_checkin_at: data.hotel_checkin_at || null,
      hotel_checkout_at: data.hotel_checkout_at || null,
      hotel_rules: data.hotel_rules || null,
      updated_at: new Date().toISOString(),
    };

    if (data.notes !== undefined) {
      updatePayload.notes = data.notes || null;
    }

    const { data: row, error } = await db
      .from('travel_departures_kanban')
      .update(updatePayload)
      .eq('id', data.id)
      .eq('store_id', existing.store_id)
      .select('*')
      .single();

    if (error) throw new Error('Erro ao atualizar detalhes: ' + error.message);
    return row as DepartureWithChecklist;
  });

export const toggleChecklistItem = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      item_id: z.string().uuid(),
      departure_id: z.string().uuid().optional(),
      is_completed: z.boolean(),
    })
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const db = getServerClient();
    const { data: existingItem } = await db
      .from('boarding_checklist_items')
      .select('id, store_id, departure_id')
      .eq('id', data.item_id)
      .maybeSingle();

    if (!existingItem) throw new Error('Item de checklist não encontrado.');
    if (existingItem.store_id !== identity.store_id && identity.role !== 'platform_admin') {
      throw new Error('Acesso não autorizado para este item.');
    }

    const { data: item, error } = await db
      .from('boarding_checklist_items')
      .update({
        is_completed: data.is_completed,
        completed_at: data.is_completed ? new Date().toISOString() : null,
        completed_by_id: data.is_completed ? identity.id : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', data.item_id)
      .eq('store_id', existingItem.store_id)
      .select()
      .single();

    if (error) throw new Error('Erro ao atualizar checklist: ' + error.message);

    const targetDepartureId = data.departure_id || item?.departure_id;

    if (targetDepartureId) {
      const { data: allItems, error: listErr } = await db
        .from('boarding_checklist_items')
        .select('is_completed, is_required')
        .eq('departure_id', targetDepartureId)
        .eq('store_id', existingItem.store_id);

      if (!listErr && allItems) {
        const required = allItems.filter(i => i.is_required);
        const completed = required.filter(i => i.is_completed);
        const pct = required.length > 0 ? Math.round((completed.length / required.length) * 100) : 100;

        await db
          .from('travel_departures_kanban')
          .update({ checklist_completed_pct: pct, updated_at: new Date().toISOString() })
          .eq('id', targetDepartureId)
          .eq('store_id', existingItem.store_id);
      }
    }

    return item as ChecklistItem;
  });

export const deleteChecklistItem = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      item_id: z.string().uuid(),
      departure_id: z.string().uuid().optional(),
    })
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const db = getServerClient();
    const { data: existingItem } = await db
      .from('boarding_checklist_items')
      .select('id, store_id, departure_id')
      .eq('id', data.item_id)
      .maybeSingle();

    if (!existingItem) throw new Error('Item de checklist não encontrado.');
    if (existingItem.store_id !== identity.store_id && identity.role !== 'platform_admin') {
      throw new Error('Acesso não autorizado para este item.');
    }

    const { error } = await db
      .from('boarding_checklist_items')
      .delete()
      .eq('id', data.item_id)
      .eq('store_id', existingItem.store_id);

    if (error) throw new Error('Erro ao excluir item: ' + error.message);
    return { success: true };
  });

export const addChecklistItem = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      store_id: z.string().uuid().optional(),
      departure_id: z.string().uuid(),
      label: z.string().min(2),
      category: z.enum(['documentation', 'health', 'insurance', 'financial', 'logistics', 'communication', 'airline', 'hotel', 'custom']),
      due_days_before: z.number().int().optional().nullable(),
      is_required: z.boolean().default(false),
    })
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data.store_id || identity.store_id;
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const { data: row, error } = await db
      .from('boarding_checklist_items')
      .insert({
        store_id: storeId,
        departure_id: data.departure_id,
        label: data.label,
        category: data.category,
        due_days_before: data.due_days_before || null,
        is_required: data.is_required,
        sort_order: 999,
      })
      .select()
      .single();

    if (error) throw new Error('Erro ao adicionar item: ' + error.message);
    return row as ChecklistItem;
  });

export const uploadBoardingDocument = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      store_id: z.string().uuid().optional(),
      departure_id: z.string().uuid(),
      document_type: z.enum(['contract', 'airline_ticket', 'hotel_voucher', 'insurance_policy', 'passport_copy', 'visa_stamp', 'vaccine_card', 'invoice', 'transfer_voucher', 'other']),
      file_url: z.string().url(),
      file_name: z.string().optional().nullable(),
      file_size_bytes: z.number().int().optional().nullable(),
      mime_type: z.string().optional().nullable(),
    })
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data.store_id || identity.store_id;
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const { data: row, error } = await db
      .from('boarding_documents')
      .insert({
        store_id: storeId,
        departure_id: data.departure_id,
        document_type: data.document_type,
        file_url: data.file_url,
        file_name: data.file_name || null,
        file_size_bytes: data.file_size_bytes || null,
        mime_type: data.mime_type || null,
        uploaded_by_id: identity.id,
        ocr_status: data.mime_type?.includes('pdf') || data.mime_type?.includes('image')
          ? 'pending'
          : 'not_applicable',
      })
      .select()
      .single();

    if (error) throw new Error('Erro ao registrar documento: ' + error.message);
    return row as BoardingDocument;
  });

export const deleteBoardingDocument = createServerFn({ method: 'POST' })
  .validator(z.object({ document_id: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const db = getServerClient();
    const { data: existingDoc } = await db
      .from('boarding_documents')
      .select('id, store_id')
      .eq('id', data.document_id)
      .maybeSingle();

    if (!existingDoc) throw new Error('Documento não encontrado.');
    if (existingDoc.store_id !== identity.store_id && identity.role !== 'platform_admin') {
      throw new Error('Acesso não autorizado para este documento.');
    }

    const { error } = await db
      .from('boarding_documents')
      .delete()
      .eq('id', data.document_id)
      .eq('store_id', existingDoc.store_id);

    if (error) throw new Error('Erro ao excluir documento: ' + error.message);
    return { success: true };
  });

export const updateDocumentOcrData = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      document_id: z.string().uuid(),
      ocr_extracted_data: z.record(z.any()),
      ocr_confidence: z.number().min(0).max(1).optional(),
      passenger_name: z.string().optional().nullable(),
      passenger_document: z.string().optional().nullable(),
      valid_until: z.string().optional().nullable(),
      issuing_country: z.string().optional().nullable(),
      booking_reference: z.string().optional().nullable(),
    })
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const db = getServerClient();
    const { data: existingDoc } = await db
      .from('boarding_documents')
      .select('id, store_id')
      .eq('id', data.document_id)
      .maybeSingle();

    if (!existingDoc) throw new Error('Documento não encontrado.');
    if (existingDoc.store_id !== identity.store_id && identity.role !== 'platform_admin') {
      throw new Error('Acesso não autorizado para este documento.');
    }

    const { data: row, error } = await db
      .from('boarding_documents')
      .update({
        ocr_status: 'completed',
        ocr_extracted_data: data.ocr_extracted_data,
        ocr_confidence: data.ocr_confidence || null,
        passenger_name: data.passenger_name || null,
        passenger_document: data.passenger_document || null,
        valid_until: data.valid_until || null,
        issuing_country: data.issuing_country || null,
        booking_reference: data.booking_reference || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', data.document_id)
      .eq('store_id', existingDoc.store_id)
      .select()
      .single();

    if (error) throw new Error('Erro ao salvar dados do OCR: ' + error.message);
    return row as BoardingDocument;
  });

export const deleteDepartureCard = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ['owner', 'admin', 'manager', 'seller']);

    const db = getServerClient();
    const { data: existing, error: fetchErr } = await db
      .from('travel_departures_kanban')
      .select('id, store_id')
      .eq('id', data.id)
      .maybeSingle();

    if (fetchErr || !existing) throw new Error('Cartão de embarque não encontrado.');
    assertStoreAccess(identity, ['owner', 'admin', 'manager', 'seller'], existing.store_id);

    const { error } = await db
      .from('travel_departures_kanban')
      .delete()
      .eq('id', data.id)
      .eq('store_id', existing.store_id);
    if (error) throw new Error('Erro ao remover cartão: ' + error.message);
    return { success: true };
  });

// ---------------------------------------------------------------------------
// Custom Checklist Templates (boarding_checklist_templates)
// ---------------------------------------------------------------------------

export interface BoardingChecklistTemplateDTO {
  id: string;
  store_id: string;
  name: string;
  destination_type: 'domestic' | 'international' | 'cruise' | 'all';
  is_default: boolean;
  items: Array<{
    label: string;
    category: ChecklistCategory;
    due_days_before: number;
    is_required: boolean;
  }>;
  created_at: string;
}

export const listChecklistTemplates = createServerFn({ method: 'GET' })
  .validator(z.object({ store_id: z.string().uuid().optional() }).optional())
  .handler(async ({ data }): Promise<BoardingChecklistTemplateDTO[]> => {
    const identity = await getServerIdentity();
    const storeId = data?.store_id || identity.store_id;
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const { data: rows, error } = await db
      .from('boarding_checklist_templates')
      .select('*')
      .eq('store_id', storeId)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) throw new Error('Erro ao listar templates de checklist: ' + error.message);
    return (rows || []) as BoardingChecklistTemplateDTO[];
  });

export const saveChecklistTemplate = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      id: z.string().uuid().optional(),
      store_id: z.string().uuid().optional(),
      name: z.string().min(2),
      destination_type: z.enum(['domestic', 'international', 'cruise', 'all']),
      is_default: z.boolean().default(true),
      items: z.array(
        z.object({
          label: z.string().min(2),
          category: z.enum(['documentation', 'health', 'insurance', 'financial', 'logistics', 'communication', 'airline', 'hotel', 'custom']),
          due_days_before: z.number().int().min(0).max(365).default(7),
          is_required: z.boolean().default(true),
        }),
      ).min(1),
    }),
  )
  .handler(async ({ data }): Promise<BoardingChecklistTemplateDTO> => {
    const identity = await getServerIdentity();
    const storeId = data.store_id || identity.store_id;
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();

    if (data.id) {
      const { data: existing } = await db
        .from('boarding_checklist_templates')
        .select('id, store_id')
        .eq('id', data.id)
        .maybeSingle();

      if (!existing) throw new Error('Template não encontrado.');
      if (existing.store_id !== identity.store_id && identity.role !== 'platform_admin') {
        throw new Error('Acesso não autorizado para este template.');
      }

      const { data: updated, error } = await db
        .from('boarding_checklist_templates')
        .update({
          name: data.name.trim(),
          destination_type: data.destination_type,
          is_default: data.is_default,
          items: data.items,
        })
        .eq('id', data.id)
        .eq('store_id', existing.store_id)
        .select('*')
        .single();

      if (error) throw new Error('Erro ao atualizar template: ' + error.message);
      return updated as BoardingChecklistTemplateDTO;
    }

    const { data: created, error } = await db
      .from('boarding_checklist_templates')
      .insert({
        store_id: storeId,
        name: data.name.trim(),
        destination_type: data.destination_type,
        is_default: data.is_default,
        items: data.items,
      })
      .select('*')
      .single();

    if (error) throw new Error('Erro ao salvar template: ' + error.message);
    return created as BoardingChecklistTemplateDTO;
  });

export const deleteChecklistTemplate = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ['owner', 'admin', 'manager', 'seller']);

    const db = getServerClient();
    const { data: existing } = await db
      .from('boarding_checklist_templates')
      .select('id, store_id')
      .eq('id', data.id)
      .maybeSingle();

    if (!existing) throw new Error('Template não encontrado.');
    assertStoreAccess(identity, ['owner', 'admin', 'manager', 'seller'], existing.store_id);

    const { error } = await db
      .from('boarding_checklist_templates')
      .delete()
      .eq('id', data.id)
      .eq('store_id', existing.store_id);

    if (error) throw new Error('Erro ao remover template: ' + error.message);
    return { success: true };
  });

export const updateDeparturePortalRequirements = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      trip_id: z.string().uuid(),
      extra_fees: z
        .array(
          z.object({
            id: z.string().min(1),
            title: z.string().min(1),
            amount_text: z.string().optional().nullable(),
            payment_timing: z.string().optional().nullable(),
            official_url: z.string().optional().nullable(),
            status: z.enum(['pendente', 'pago', 'nao_pago', 'cortesia']),
            enabled: z.boolean().default(true),
            airport_iata: z.string().optional().nullable(),
            deadline: z.string().optional().nullable(),
            notes: z.string().optional().nullable(),
          }),
        )
        .optional(),
      required_procedures: z
        .array(
          z.object({
            id: z.string().min(1),
            title: z.string().min(1),
            category: z.string().optional().nullable(),
            status: z.enum(['pendente', 'em_analise', 'concluido', 'visto_emitido']),
            enabled: z.boolean().default(true),
            deadline: z.string().optional().nullable(),
            official_url: z.string().optional().nullable(),
            instructions: z.string().optional().nullable(),
            proof_url: z.string().optional().nullable(),
          }),
        )
        .optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const db = getServerClient();
    const { data: trip, error: fetchErr } = await db
      .from('tourism_trips')
      .select('id, store_id, portal_content')
      .eq('id', data.trip_id)
      .maybeSingle();

    if (fetchErr || !trip) throw new Error('Viagem não encontrada.');
    if (trip.store_id !== identity.store_id && identity.role !== 'platform_admin') {
      throw new Error('Acesso não autorizado para esta viagem.');
    }

    const prevPortal =
      trip.portal_content && typeof trip.portal_content === 'object' ? trip.portal_content : {};

    const nextPortal = {
      ...prevPortal,
      ...(data.extra_fees !== undefined ? { extra_fees: data.extra_fees } : {}),
      ...(data.required_procedures !== undefined ? { required_procedures: data.required_procedures } : {}),
      updated_at: new Date().toISOString(),
    };

    const { error: updErr } = await db
      .from('tourism_trips')
      .update({ portal_content: nextPortal, updated_at: new Date().toISOString() })
      .eq('id', trip.id)
      .eq('store_id', trip.store_id);

    if (updErr) throw new Error('Erro ao atualizar taxas/documentos da viagem: ' + updErr.message);
    return { success: true };
  });

export const applyChecklistTemplateToDeparture = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      departure_id: z.string().uuid(),
      template_id: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const db = getServerClient();
    const [{ data: dep }, { data: tpl }] = await Promise.all([
      db.from('travel_departures_kanban').select('id, store_id').eq('id', data.departure_id).maybeSingle(),
      db.from('boarding_checklist_templates').select('id, store_id, items').eq('id', data.template_id).maybeSingle(),
    ]);

    if (!dep || !tpl) throw new Error('Embarque ou template não encontrado.');
    if (
      (dep.store_id !== identity.store_id || tpl.store_id !== identity.store_id) &&
      identity.role !== 'platform_admin'
    ) {
      throw new Error('Acesso não autorizado.');
    }

    const { data: existingItems } = await db
      .from('boarding_checklist_items')
      .select('label')
      .eq('departure_id', dep.id)
      .eq('store_id', dep.store_id);

    const existingLabels = new Set((existingItems || []).map((i: any) => String(i.label || '').trim().toLowerCase()));
    const tplItems = Array.isArray(tpl.items) ? tpl.items : [];
    const toInsert = tplItems
      .filter((item: any) => item?.label && !existingLabels.has(String(item.label).trim().toLowerCase()))
      .map((item: any, idx: number) => ({
        store_id: dep.store_id,
        departure_id: dep.id,
        category: item.category || 'custom',
        label: String(item.label).trim(),
        due_days_before: Number.isFinite(Number(item.due_days_before)) ? Number(item.due_days_before) : 7,
        is_required: item.is_required !== false,
        sort_order: 200 + idx,
        is_completed: false,
      }));

    if (toInsert.length > 0) {
      const { error } = await db.from('boarding_checklist_items').insert(toInsert);
      if (error) throw new Error('Erro ao aplicar template: ' + error.message);
    }

    return { success: true, addedCount: toInsert.length };
  });

export const applySuggestedStagesBatch = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      updates: z
        .array(
          z.object({
            id: z.string().uuid(),
            stage: z.enum(['booked', 'vouchers_ready', 'checkin_48h', 'traveling', 'post_trip', 'completed']),
          }),
        )
        .min(1)
        .max(100),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);

    const db = getServerClient();
    const storeId = identity.store_id;
    let updatedCount = 0;

    for (const item of data.updates) {
      let query = db
        .from('travel_departures_kanban')
        .update({ stage: item.stage, updated_at: new Date().toISOString() })
        .eq('id', item.id);
      if (identity.role !== 'platform_admin' && storeId) {
        query = query.eq('store_id', storeId);
      }
      const { error } = await query;
      if (!error) updatedCount += 1;
    }

    return { success: true, updatedCount };
  });
