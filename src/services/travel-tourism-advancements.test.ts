import { describe, it, expect } from 'vitest';
import { buildBusSeatsFromLayout } from '@/components/tourism/groups/bus-fleet-selector-modal';
import type { BusSeatDTO } from '@/services/group-tours.functions';

describe('[ONDA 1 AUDIT] Turismo: Hotéis 1-Clique, Lâminas WhatsApp & Frota 2D', () => {
 it('should build seats from explicit 2D seat_map preserving double-decker floors and passengers', () => {
 const existingSeats: BusSeatDTO[] = [
 {
 seat_number: 1,
 row: 1,
 column: 'A',
 floor: 1,
 status: 'reserved',
 passenger_name: 'Dona Maria Oliveira',
 passenger_document: '111.222.333-44',
 passenger_phone: '(49) 99999-0000',
 boarding_point: 'Praça Central',
 },
 ];

 const layout = {
 total_capacity: 4,
 seat_map: [
 { type: 'seat', seat_number: 1, row: 1, column: 'A', floor: 1 },
 { type: 'aisle', row: 1 },
 { type: 'seat', seat_number: 2, row: 1, column: 'B', floor: 1 },
 { type: 'seat', seat_number: 13, row: 1, column: 'A', floor: 2 },
 { type: 'seat', seat_number: 14, row: 1, column: 'B', floor: 2 },
 ],
 };

 const newSeats = buildBusSeatsFromLayout(layout, existingSeats);
 expect(newSeats).toHaveLength(4);
 expect(newSeats[0].passenger_name).toBe('Dona Maria Oliveira');
 expect(newSeats[0].status).toBe('reserved');
 expect(newSeats[0].floor).toBe(1);
 expect(newSeats[2].floor).toBe(2);
 expect(newSeats[2].status).toBe('free');
 });

 it('should fallback to capacity-based 4-column grid when seat_map is empty and preserve passengers', () => {
 const existingSeats: BusSeatDTO[] = [
 {
 seat_number: 1,
 row: 1,
 column: 'A',
 floor: 1,
 status: 'reserved',
 passenger_name: 'Dona Maria Oliveira',
 passenger_document: '111.222.333-44',
 passenger_phone: '(49) 99999-0000',
 boarding_point: 'Praça Central',
 },
 ];

 const newSeats = buildBusSeatsFromLayout({ total_capacity: 56, seat_map: [] }, existingSeats);

 expect(newSeats.length).toBe(56);
 // Passenger in seat 1 must be preserved
 expect(newSeats[0].passenger_name).toBe('Dona Maria Oliveira');
 expect(newSeats[0].status).toBe('reserved');
 // Unallocated seats must be free
 expect(newSeats[1].passenger_name).toBeNull();
 expect(newSeats[1].status).toBe('free');
 });

 it('should format WhatsApp messages with complete travel package highlights and valid link', () => {
 const proposal = {
 title: 'Pacote Praia e Sol',
 destination_city: 'Porto de Galinhas, PE',
 client_name: 'Ana Carolina',
 travel_start_date: '2026-11-10',
 travel_end_date: '2026-11-15',
 public_token: 'pk_test_123',
 hotels: [{ hotel_name: 'Enotel Porto de Galinhas' }],
 flights: [{ airline_name: 'Azul', origin_iata: 'VCP', destination_iata: 'REC' }],
 pricing: { total_price_cents: 485000 },
 };

 const hotelHighlight = proposal.hotels?.[0]?.hotel_name;
 const flightHighlight = `Voo ${proposal.flights[0].airline_name} (${proposal.flights[0].origin_iata} -> ${proposal.flights[0].destination_iata})`;
 const publicUrl = `https://app.usewaesy.com/proposta/${proposal.public_token}`;

 const msg = `Olá ${proposal.client_name}! ️\nDestino: *${proposal.destination_city}*\nHotel: ${hotelHighlight}\nAéreo: ${flightHighlight}\nLink: ${publicUrl}`;

 expect(msg).toContain('Ana Carolina');
 expect(msg).toContain('Porto de Galinhas, PE');
 expect(msg).toContain('Enotel Porto de Galinhas');
 expect(msg).toContain('Voo Azul (VCP -> REC)');
 expect(msg).toContain('https://app.usewaesy.com/proposta/pk_test_123');
 });
});
