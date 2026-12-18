import type { DepartureStage } from '@/types/travel-departures';

const AIRLINE_CHECKIN_MAP: Record<string, string> = {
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
  UA: 'https://www.united.com/en/us/checkin',
  DL: 'https://www.delta.com/us/en/check-in/overview',
  IB: 'https://www.iberia.com/en/check-in/',
  TP: 'https://www.tapair.com/pt/check-in',
  AF: 'https://wwws.airfrance.com/en/check-in',
  KL: 'https://www.klm.com/travel/pt_pt/fly/check_in/index.htm',
  CM: 'https://checkin.si.amadeus.net/static/PRD/CM/',
  EK: 'https://www.emirates.com/br/portuguese/manage-booking/online-check-in/',
  QR: 'https://www.qatarairways.com/pt-br/check-in.html',
  AV: 'https://www.avianca.com/br/pt/experiencia-de-viagem/check-in-online/',
  AR: 'https://www.aerolineas.com.ar/check-in',
  UX: 'https://www.aireuropa.com/br/pt/aea/check-in-online.html',
  BA: 'https://www.britishairways.com/travel/olcilandingpage/public/en_br',
  LH: 'https://www.lufthansa.com/br/pt/online-check-in',
};

const STAGE_RANK: Record<DepartureStage, number> = {
  booked: 1,
  vouchers_ready: 2,
  checkin_48h: 3,
  traveling: 4,
  post_trip: 5,
  completed: 6,
};

const DEFAULT_TEMPLATES: Record<
  'domestic' | 'international' | 'cruise',
  Array<{ label: string; category: string; due_days_before: number; is_required: boolean }>
> = {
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
    { label: 'Passaporte ou RG válido para embarque marítimo', category: 'documentation', due_days_before: 90, is_required: true },
    { label: 'Cartão de embarque do cruzeiro emitido', category: 'airline', due_days_before: 7, is_required: true },
    { label: 'Taxa de embarque portuário paga', category: 'financial', due_days_before: 14, is_required: true },
    { label: 'Seguro viagem marítimo contratado', category: 'insurance', due_days_before: 30, is_required: true },
    { label: 'Voucher de transfer porto->navio confirmado', category: 'logistics', due_days_before: 3, is_required: true },
    { label: 'Programa de bordo enviado ao cliente', category: 'communication', due_days_before: 7, is_required: true },
  ],
};

export function normalizeAirlineCode(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  const upper = raw.trim().toUpperCase();
  if (upper.includes('LATAM')) return 'LA';
  if (upper.includes('GOL')) return 'G3';
  if (upper.includes('AZUL')) return 'AD';
  if (upper.includes('AMERICAN')) return 'AA';
  if (upper.includes('UNITED')) return 'UA';
  if (upper.includes('DELTA')) return 'DL';
  if (upper.includes('TAP')) return 'TP';
  if (upper.includes('IBERIA')) return 'IB';
  if (upper.includes('AIR FRANCE')) return 'AF';
  if (upper.includes('KLM')) return 'KL';
  if (upper.includes('COPA')) return 'CM';
  if (upper.includes('EMIRATES')) return 'EK';
  if (upper.includes('QATAR')) return 'QR';
  if (upper.includes('AVIANCA')) return 'AV';
  if (upper.includes('AEROLINEAS')) return 'AR';
  if (upper.includes('LUFTHANSA')) return 'LH';
  const cleaned = upper.replace(/[^A-Z0-9]/g, '');
  if (cleaned.length >= 2 && cleaned.length <= 3) return cleaned;
  const prefixMatch = cleaned.match(/^([A-Z]{2}|[A-Z]\d|\d[A-Z])/);
  return prefixMatch ? prefixMatch[1] : cleaned.slice(0, 3) || null;
}

export function resolveCheckinLinkFromCode(code?: string | null): string | null {
  const norm = normalizeAirlineCode(code);
  if (!norm) return null;
  return AIRLINE_CHECKIN_MAP[norm] || null;
}

export function inferDestinationType(
  destination?: string | null,
  hasIntlSignals = false,
): 'domestic' | 'international' | 'cruise' {
  const text = String(destination || '').toLowerCase();
  if (text.includes('cruzeiro') || text.includes('msc ') || text.includes('costa ') || text.includes('navio')) {
    return 'cruise';
  }
  if (hasIntlSignals) return 'international';
  const intlHints = [
    'eua', 'estados unidos', 'orlando', 'miami', 'nova york', 'new york', 'las vegas',
    'cancun', 'cancún', 'punta cana', 'caribe', 'méxico', 'mexico', 'europa', 'paris',
    'londres', 'roma', 'lisboa', 'madri', 'madrid', 'barcelona', 'itália', 'italia',
    'portugal', 'espanha', 'frança', 'franca', 'dubai', 'buenos aires', 'bariloche',
    'santiago', 'chile', 'argentina', 'uruguai', 'montevideu', 'peru', 'lima', 'cusco',
    'colombia', 'colômbia', 'cartagena', 'san andres', 'japão', 'japao', 'canadá', 'canada',
  ];
  if (intlHints.some((hint) => text.includes(hint))) {
    return 'international';
  }
  return 'domestic';
}

export function extractFlightMetadataFromTrip(
  flights?: any[] | null,
  confirmationItems?: any[] | null,
): { airlineCode: string | null; flightNumber: string | null; airlineLocator: string | null } {
  const flightList = Array.isArray(flights) ? flights : [];
  const firstFlight = flightList[0] || null;
  const confFlight = Array.isArray(confirmationItems)
    ? confirmationItems.find((c: any) => c?.item_type === 'flight' && c?.status !== 'cancelled')
    : null;

  const rawAirline =
    firstFlight?.airline_code ||
    firstFlight?.airline ||
    firstFlight?.airline_name ||
    firstFlight?.cia ||
    confFlight?.provider_name ||
    null;

  const rawFlightNum =
    firstFlight?.flight_number ||
    firstFlight?.flightNumber ||
    firstFlight?.voo ||
    null;

  const rawLocator =
    firstFlight?.airline_locator ||
    firstFlight?.locator ||
    firstFlight?.pnr ||
    firstFlight?.gds_locator ||
    confFlight?.locator_code ||
    null;

  const airlineCode = normalizeAirlineCode(rawAirline) || normalizeAirlineCode(rawFlightNum);

  return {
    airlineCode,
    flightNumber: rawFlightNum ? String(rawFlightNum).trim().toUpperCase() : null,
    airlineLocator: rawLocator ? String(rawLocator).trim().toUpperCase() : null,
  };
}

export function extractHotelMetadataFromTrip(
  hotels?: any[] | null,
  confirmationItems?: any[] | null,
): { hotelName: string | null; hotelCheckinAt: string | null; hotelCheckoutAt: string | null } {
  const hotelList = Array.isArray(hotels) ? hotels : [];
  const firstHotel = hotelList[0] || null;
  const confHotel = Array.isArray(confirmationItems)
    ? confirmationItems.find((c: any) => c?.item_type === 'hotel' && c?.status !== 'cancelled')
    : null;

  const hotelName =
    firstHotel?.hotel_name ||
    firstHotel?.name ||
    firstHotel?.hotel ||
    confHotel?.provider_name ||
    null;

  const rawCheckin = firstHotel?.check_in || firstHotel?.checkin || firstHotel?.checkin_date || null;
  const rawCheckout = firstHotel?.check_out || firstHotel?.checkout || firstHotel?.checkout_date || null;

  const toIsoOrNull = (val: unknown): string | null => {
    if (!val) return null;
    const str = String(val).trim();
    if (!/^\d{4}-\d{2}-\d{2}/.test(str)) return null;
    return str.length === 10 ? `${str}T14:00:00Z` : str;
  };

  return {
    hotelName: hotelName ? String(hotelName).trim() : null,
    hotelCheckinAt: toIsoOrNull(rawCheckin),
    hotelCheckoutAt: toIsoOrNull(rawCheckout),
  };
}

export function computeSuggestedDepartureStage(params: {
  currentStage: DepartureStage;
  departureDate?: string | null;
  returnDate?: string | null;
  vouchersCount: number;
  vouchersReleased: boolean;
  nowMs?: number;
}): DepartureStage {
  const now = params.nowMs ?? Date.now();
  const depMs = params.departureDate ? new Date(params.departureDate).getTime() : NaN;
  const retMs = params.returnDate ? new Date(params.returnDate).getTime() : NaN;

  if (!Number.isFinite(depMs)) {
    return params.vouchersReleased || params.vouchersCount > 0 ? 'vouchers_ready' : params.currentStage;
  }

  const hoursUntilDep = (depMs - now) / (1000 * 60 * 60);
  const endBoundaryMs = Number.isFinite(retMs) ? retMs + 24 * 60 * 60 * 1000 : depMs + 24 * 60 * 60 * 1000;

  if (now > endBoundaryMs) {
    return params.currentStage === 'completed' ? 'completed' : 'post_trip';
  }
  if (hoursUntilDep <= 0) {
    return 'traveling';
  }
  if (hoursUntilDep <= 48) {
    return 'checkin_48h';
  }
  if (params.vouchersReleased || params.vouchersCount > 0) {
    return 'vouchers_ready';
  }
  return 'booked';
}

export interface UpsertDepartureFromTripParams {
  storeId: string;
  tripId: string;
  clientName: string;
  clientPhone?: string | null;
  destination: string;
  departureDate?: string | null;
  returnDate?: string | null;
  passengersCount?: number;
  flights?: any[] | null;
  hotels?: any[] | null;
  confirmationItems?: any[] | null;
  airlineCode?: string | null;
  flightNumber?: string | null;
  airlineLocator?: string | null;
  hotelName?: string | null;
  notes?: string | null;
  hasIntlSignals?: boolean;
  promoteToStage?: DepartureStage | null;
  seedChecklistIfMissing?: boolean;
}

export async function resolveStoreChecklistTemplate(
  supabase: any,
  storeId: string,
  destinationType: 'domestic' | 'international' | 'cruise',
): Promise<Array<{ label: string; category: string; due_days_before: number; is_required: boolean }>> {
  try {
    const { data: templates } = await supabase
      .from('boarding_checklist_templates')
      .select('id, destination_type, is_default, items')
      .eq('store_id', storeId)
      .in('destination_type', [destinationType, 'all'])
      .order('is_default', { ascending: false })
      .limit(5);

    const list = Array.isArray(templates) ? templates : [];
    const exactMatch = list.find((t: any) => t.destination_type === destinationType && Array.isArray(t.items) && t.items.length > 0);
    const fallbackAll = list.find((t: any) => t.destination_type === 'all' && Array.isArray(t.items) && t.items.length > 0);
    const chosen = exactMatch || fallbackAll;

    if (chosen && Array.isArray(chosen.items) && chosen.items.length > 0) {
      return chosen.items
        .filter((item: any) => item && typeof item.label === 'string' && item.label.trim().length > 0)
        .map((item: any) => ({
          label: String(item.label).trim(),
          category: String(item.category || 'custom'),
          due_days_before: Number.isFinite(Number(item.due_days_before)) ? Number(item.due_days_before) : 7,
          is_required: item.is_required !== false,
        }));
    }
  } catch {
    // Fallback para template padrão em memória
  }
  return DEFAULT_TEMPLATES[destinationType] || DEFAULT_TEMPLATES.domestic;
}

export async function upsertDepartureCardForTripServer(
  supabase: any,
  params: UpsertDepartureFromTripParams,
): Promise<{ departureId: string | null; created: boolean }> {
  const depDateRaw = params.departureDate ? String(params.departureDate).trim() : '';
  if (!depDateRaw || !params.storeId || !params.tripId) {
    return { departureId: null, created: false };
  }

  const depIso = depDateRaw.length === 10 ? `${depDateRaw}T09:00:00Z` : depDateRaw;
  const retIso = params.returnDate
    ? String(params.returnDate).trim().length === 10
      ? `${String(params.returnDate).trim()}T18:00:00Z`
      : String(params.returnDate).trim()
    : null;

  const extractedFlight = extractFlightMetadataFromTrip(params.flights, params.confirmationItems);
  const extractedHotel = extractHotelMetadataFromTrip(params.hotels, params.confirmationItems);

  const airlineCode = normalizeAirlineCode(params.airlineCode) || extractedFlight.airlineCode;
  const flightNumber = params.flightNumber?.trim().toUpperCase() || extractedFlight.flightNumber;
  const airlineLocator = params.airlineLocator?.trim().toUpperCase() || extractedFlight.airlineLocator;
  const hotelName = params.hotelName?.trim() || extractedHotel.hotelName;
  const checkinLink = resolveCheckinLinkFromCode(airlineCode);
  const destinationType = inferDestinationType(params.destination, params.hasIntlSignals);

  // 1. Lookup by trip_id first
  let existing: any = null;
  const { data: byTrip } = await supabase
    .from('travel_departures_kanban')
    .select('*')
    .eq('store_id', params.storeId)
    .eq('trip_id', params.tripId)
    .limit(1)
    .maybeSingle();

  existing = byTrip || null;

  // 2. Fallback lookup by client_name + departure_date prefix (links legacy cards with trip_id = null)
  if (!existing && params.clientName) {
    const depPrefix = depDateRaw.slice(0, 10);
    const { data: candidates } = await supabase
      .from('travel_departures_kanban')
      .select('*')
      .eq('store_id', params.storeId)
      .ilike('client_name', params.clientName.trim())
      .limit(10);

    existing =
      (candidates || []).find(
        (c: any) => !c.trip_id && String(c.departure_date || '').slice(0, 10) === depPrefix,
      ) || null;
  }

  let departureId: string | null = existing?.id || null;
  let created = false;

  if (existing?.id) {
    const currentStage = (existing.stage || 'booked') as DepartureStage;
    const nextStage =
      params.promoteToStage && (STAGE_RANK[params.promoteToStage] || 0) > (STAGE_RANK[currentStage] || 0)
        ? params.promoteToStage
        : currentStage;

    const patch: Record<string, any> = {
      trip_id: params.tripId,
      client_name: params.clientName.trim() || existing.client_name,
      client_phone: params.clientPhone ?? existing.client_phone ?? null,
      destination: params.destination.trim() || existing.destination,
      departure_date: depIso,
      return_date: retIso ?? existing.return_date ?? null,
      passengers_count: Math.max(1, params.passengersCount || existing.passengers_count || 1),
      stage: nextStage,
      airline_code: airlineCode || existing.airline_code || null,
      flight_number: flightNumber || existing.flight_number || null,
      airline_locator: airlineLocator || existing.airline_locator || null,
      checkin_link: checkinLink || existing.checkin_link || null,
      hotel_name: hotelName || existing.hotel_name || null,
      hotel_checkin_at: extractedHotel.hotelCheckinAt || existing.hotel_checkin_at || null,
      hotel_checkout_at: extractedHotel.hotelCheckoutAt || existing.hotel_checkout_at || null,
      destination_type: existing.destination_type || destinationType,
      updated_at: new Date().toISOString(),
    };
    if (params.notes && !existing.notes) {
      patch.notes = params.notes;
    }

    await supabase
      .from('travel_departures_kanban')
      .update(patch)
      .eq('id', existing.id)
      .eq('store_id', params.storeId);
  } else {
    const { data: inserted } = await supabase
      .from('travel_departures_kanban')
      .insert({
        store_id: params.storeId,
        trip_id: params.tripId,
        client_name: params.clientName.trim() || 'Passageiro',
        client_phone: params.clientPhone || null,
        destination: params.destination.trim() || 'Destino',
        departure_date: depIso,
        return_date: retIso,
        stage: params.promoteToStage || 'booked',
        passengers_count: Math.max(1, params.passengersCount || 1),
        airline_code: airlineCode,
        flight_number: flightNumber,
        airline_locator: airlineLocator,
        checkin_link: checkinLink,
        hotel_name: hotelName,
        hotel_checkin_at: extractedHotel.hotelCheckinAt,
        hotel_checkout_at: extractedHotel.hotelCheckoutAt,
        destination_type: destinationType,
        notes: params.notes || null,
      })
      .select('id')
      .maybeSingle();

    departureId = inserted?.id || null;
    created = Boolean(departureId);
  }

  // 3. Seed default checklist items if requested and currently empty
  if (departureId && params.seedChecklistIfMissing !== false) {
    const { data: existingItems } = await supabase
      .from('boarding_checklist_items')
      .select('id')
      .eq('store_id', params.storeId)
      .eq('departure_id', departureId)
      .limit(1);

    if (!existingItems || existingItems.length === 0) {
      const template = await resolveStoreChecklistTemplate(supabase, params.storeId, destinationType);
      const rows = template.map((item, idx) => ({
        store_id: params.storeId,
        departure_id: departureId,
        category: item.category,
        label: item.label,
        due_days_before: item.due_days_before,
        is_required: item.is_required,
        sort_order: idx,
        is_completed: false,
      }));
      await supabase.from('boarding_checklist_items').insert(rows);
    }
  }

  return { departureId, created };
}
