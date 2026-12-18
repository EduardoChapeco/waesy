import { describe, expect, it, vi } from 'vitest';
import {
  computeSuggestedDepartureStage,
  extractFlightMetadataFromTrip,
  extractHotelMetadataFromTrip,
  inferDestinationType,
  normalizeAirlineCode,
  resolveCheckinLinkFromCode,
  resolveStoreChecklistTemplate,
  upsertDepartureCardForTripServer,
} from '../travel-departures-sync.server';

function createMockSupabase(initialDepartures: any[] = [], initialChecklist: any[] = []) {
  const departures = [...initialDepartures];
  const checklist = [...initialChecklist];

  return {
    _departures: departures,
    _checklist: checklist,
    from(table: string) {
      let filters: Array<(row: any) => boolean> = [];
      const chain: any = {
        select: () => chain,
        eq(col: string, val: any) {
          filters.push((row) => row[col] === val);
          return chain;
        },
        ilike(col: string, val: string) {
          const target = String(val || '').toLowerCase();
          filters.push((row) => String(row[col] || '').toLowerCase() === target);
          return chain;
        },
        limit: () => chain,
        maybeSingle: async () => {
          const src = table === 'travel_departures_kanban' ? departures : checklist;
          const found = src.find((r) => filters.every((fn) => fn(r))) || null;
          return { data: found, error: null };
        },
        then(resolve: any) {
          const src = table === 'travel_departures_kanban' ? departures : checklist;
          const rows = src.filter((r) => filters.every((fn) => fn(r)));
          return Promise.resolve({ data: rows, error: null }).then(resolve);
        },
        insert(payload: any) {
          const rows = Array.isArray(payload) ? payload : [payload];
          const inserted = rows.map((r, i) => ({
            id: r.id || `${table}-${Date.now()}-${i}`,
            ...r,
          }));
          if (table === 'travel_departures_kanban') departures.push(...inserted);
          if (table === 'boarding_checklist_items') checklist.push(...inserted);
          return {
            select: () => ({
              maybeSingle: async () => ({ data: inserted[0] || null, error: null }),
              single: async () => ({ data: inserted[0] || null, error: null }),
            }),
            then: (resolve: any) => Promise.resolve({ data: inserted, error: null }).then(resolve),
          };
        },
        update(patch: any) {
          return {
            eq(col: string, val: any) {
              filters.push((row) => row[col] === val);
              return this;
            },
            then(resolve: any) {
              const src = table === 'travel_departures_kanban' ? departures : checklist;
              for (const row of src) {
                if (filters.every((fn) => fn(row))) {
                  Object.assign(row, patch);
                }
              }
              return Promise.resolve({ data: null, error: null }).then(resolve);
            },
          };
        },
      };
      return chain;
    },
  };
}

describe('travel-departures-sync.server — Torre de Controle de Embarques', () => {
  it('normaliza códigos de cias aéreas e resolve URL de check-in', () => {
    expect(normalizeAirlineCode('LATAM Airlines')).toBe('LA');
    expect(normalizeAirlineCode('Gol Linhas Aéreas')).toBe('G3');
    expect(normalizeAirlineCode('Azul')).toBe('AD');
    expect(normalizeAirlineCode('LA3214')).toBe('LA');
    expect(resolveCheckinLinkFromCode('LATAM')).toContain('latam.com');
    expect(resolveCheckinLinkFromCode('AD')).toContain('azul.com.br');
    expect(resolveCheckinLinkFromCode('')).toBeNull();
  });

  it('infere tipo de destino corretamente (nacional, internacional, cruzeiro)', () => {
    expect(inferDestinationType('Maragogi, AL')).toBe('domestic');
    expect(inferDestinationType('Orlando, EUA')).toBe('international');
    expect(inferDestinationType('Cruzeiro MSC Seaview')).toBe('cruise');
    expect(inferDestinationType('Destino Qualquer', true)).toBe('international');
  });

  it('extrai metadados de voo e hotel da viagem e confirmações', () => {
    const flight = extractFlightMetadataFromTrip(
      [{ airline_name: 'LATAM', flight_number: 'LA3214', locator: 'abc999' }],
      [],
    );
    expect(flight).toEqual({ airlineCode: 'LA', flightNumber: 'LA3214', airlineLocator: 'ABC999' });

    const fallbackFlight = extractFlightMetadataFromTrip([], [
      { item_type: 'flight', provider_name: 'GOL', locator_code: 'xy1234', status: 'confirmed' },
    ]);
    expect(fallbackFlight).toEqual({ airlineCode: 'G3', flightNumber: null, airlineLocator: 'XY1234' });

    const hotel = extractHotelMetadataFromTrip(
      [{ hotel_name: 'Salinas Maragogi', check_in: '2026-06-02', check_out: '2026-06-09' }],
      [],
    );
    expect(hotel.hotelName).toBe('Salinas Maragogi');
    expect(hotel.hotelCheckinAt).toBe('2026-06-02T14:00:00Z');
  });

  it('calcula estágio sugerido conforme janela temporal e emissão de vouchers', () => {
    const now = new Date('2026-06-01T12:00:00Z').getTime();

    expect(
      computeSuggestedDepartureStage({
        currentStage: 'booked',
        departureDate: '2026-06-20T09:00:00Z',
        returnDate: '2026-06-25T18:00:00Z',
        vouchersCount: 0,
        vouchersReleased: false,
        nowMs: now,
      }),
    ).toBe('booked');

    expect(
      computeSuggestedDepartureStage({
        currentStage: 'booked',
        departureDate: '2026-06-20T09:00:00Z',
        returnDate: '2026-06-25T18:00:00Z',
        vouchersCount: 2,
        vouchersReleased: true,
        nowMs: now,
      }),
    ).toBe('vouchers_ready');

    expect(
      computeSuggestedDepartureStage({
        currentStage: 'vouchers_ready',
        departureDate: '2026-06-02T18:00:00Z',
        returnDate: '2026-06-08T18:00:00Z',
        vouchersCount: 2,
        vouchersReleased: true,
        nowMs: now,
      }),
    ).toBe('checkin_48h');

    expect(
      computeSuggestedDepartureStage({
        currentStage: 'checkin_48h',
        departureDate: '2026-05-30T09:00:00Z',
        returnDate: '2026-06-05T18:00:00Z',
        vouchersCount: 2,
        vouchersReleased: true,
        nowMs: now,
      }),
    ).toBe('traveling');

    expect(
      computeSuggestedDepartureStage({
        currentStage: 'traveling',
        departureDate: '2026-05-20T09:00:00Z',
        returnDate: '2026-05-28T18:00:00Z',
        vouchersCount: 2,
        vouchersReleased: true,
        nowMs: now,
      }),
    ).toBe('post_trip');
  });

  it('cria card vinculado por trip_id com checklist padrão e vincula cards legados sem duplicar', async () => {
    const db = createMockSupabase();
    const res1 = await upsertDepartureCardForTripServer(db, {
      storeId: 'store-1',
      tripId: 'trip-1',
      clientName: 'Juliana Cassol',
      destination: 'Maragogi',
      departureDate: '2026-06-02',
      returnDate: '2026-06-09',
      passengersCount: 2,
      flights: [{ airline_name: 'LATAM', flight_number: 'LA3214', locator: 'PNR123' }],
      hotels: [{ hotel_name: 'Salinas Maragogi' }],
      seedChecklistIfMissing: true,
    });

    expect(res1.created).toBe(true);
    expect(db._departures).toHaveLength(1);
    expect(db._departures[0].trip_id).toBe('trip-1');
    expect(db._departures[0].airline_code).toBe('LA');
    expect(db._departures[0].airline_locator).toBe('PNR123');
    expect(db._departures[0].hotel_name).toBe('Salinas Maragogi');
    expect(db._checklist.length).toBeGreaterThanOrEqual(6);

    // Promove para vouchers_ready sem duplicar card nem checklist
    const res2 = await upsertDepartureCardForTripServer(db, {
      storeId: 'store-1',
      tripId: 'trip-1',
      clientName: 'Juliana Cassol',
      destination: 'Maragogi',
      departureDate: '2026-06-02',
      promoteToStage: 'vouchers_ready',
      seedChecklistIfMissing: true,
    });

    expect(res2.created).toBe(false);
    expect(db._departures).toHaveLength(1);
    expect(db._departures[0].stage).toBe('vouchers_ready');
    expect(db._checklist.length).toBe(6);

    // Vincula card legado (trip_id: null) pelo nome + data
    const dbLegacy = createMockSupabase([
      {
        id: 'legacy-1',
        store_id: 'store-1',
        trip_id: null,
        client_name: 'Juliana Cassol',
        destination: 'Maragogi',
        departure_date: '2026-06-02T09:00:00Z',
        stage: 'checkin_48h',
      },
    ]);

    const res3 = await upsertDepartureCardForTripServer(dbLegacy, {
      storeId: 'store-1',
      tripId: 'trip-99',
      clientName: 'Juliana Cassol',
      destination: 'Maragogi',
      departureDate: '2026-06-02',
      promoteToStage: 'vouchers_ready', // não deve regredir de checkin_48h
      seedChecklistIfMissing: true,
    });

    expect(res3.created).toBe(false);
    expect(dbLegacy._departures[0].trip_id).toBe('trip-99');
    expect(dbLegacy._departures[0].stage).toBe('checkin_48h');
    expect(dbLegacy._checklist.length).toBe(6);
  });

  it('usa template customizado da agência em boarding_checklist_templates quando disponível', async () => {
    const customDb = {
      from() {
        const chain: any = {
          select: () => chain,
          eq: () => chain,
          in: () => chain,
          order: () => chain,
          limit: () =>
            Promise.resolve({
              data: [
                {
                  id: 'tpl-1',
                  destination_type: 'international',
                  is_default: true,
                  items: [
                    { label: 'Conferir ESTA / ETIAS', category: 'documentation', due_days_before: 30, is_required: true },
                    { label: 'Emitir Chip Internacional', category: 'logistics', due_days_before: 7, is_required: false },
                  ],
                },
              ],
              error: null,
            }),
        };
        return chain;
      },
    };

    const resolved = await resolveStoreChecklistTemplate(customDb, 'store-1', 'international');
    expect(resolved).toHaveLength(2);
    expect(resolved[0].label).toBe('Conferir ESTA / ETIAS');
    expect(resolved[1].is_required).toBe(false);
  });
});
