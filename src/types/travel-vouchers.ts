export type VoucherType = 'flight' | 'hotel' | 'transfer' | 'package' | 'insurance' | 'tour' | 'car_rental' | 'activity' | 'other';

export interface VoucherFlightData {
 airline?: string;
 flightNumber?: string;
 flight_number?: string;
 origin?: string;
 destination?: string;
 departureDate?: string;
 date?: string;
 departureTime?: string;
 departure_time?: string;
 arrivalTime?: string;
 arrival_time?: string;
 gate?: string;
 terminal?: string;
 seat?: string;
 baggage?: string;
 cabinClass?: string;
 class?: string;
 locator?: string;
 notes?: string;
}

export interface VoucherHotelData {
 hotelName?: string;
 name?: string;
 city?: string;
 address?: string;
 checkInDate?: string;
 checkIn?: string;
 checkin?: string;
 checkOutDate?: string;
 checkOut?: string;
 checkout?: string;
 nights?: number;
 roomType?: string;
 room_type?: string;
 boardBasis?: string;
 meal_plan?: string;
 confirmationCode?: string;
 confirmation?: string;
 phone?: string;
 notes?: string;
}

export interface VoucherTransferData {
 type?: string;
 name?: string;
 pickupLocation?: string;
 origin?: string;
 dropoffLocation?: string;
 destination?: string;
 date?: string;
 pickupTime?: string;
 pickup_time?: string;
 driverName?: string;
 driverPhone?: string;
 driverContact?: string;
 vehicleType?: string;
 supplier?: string;
 confirmationCode?: string;
 confirmation?: string;
 notes?: string;
}

export interface VoucherTourData {
 title: string;
 date?: string;
 duration?: string;
 location?: string;
 meeting_point?: string;
 notes?: string;
}

export interface VoucherPassengerData {
 name: string;
 document?: string;
 document_type?: string;
 seat?: string;
}

export interface VoucherItineraryDayData {
 day_number: number;
 date?: string;
 city?: string;
 title: string;
 description: string;
 hotel_name?: string;
 overnight_city?: string;
 included_meals?: string[];
 transfers?: string[];
 activities?: string[];
}

export interface TravelVoucherDTO {
 id: string;
 store_id: string;
 trip_id?: string | null;
 voucher_number: string;
 voucher_type: VoucherType;
 title: string;
 passenger_name: string;
 passenger_document?: string | null;
 qr_code_hash?: string | null;
 flight_data: VoucherFlightData;
 hotel_data: VoucherHotelData;
 transfer_data: VoucherTransferData;
 passengers_data?: VoucherPassengerData[];
 flights_data?: VoucherFlightData[];
 hotels_data?: VoucherHotelData[];
 transfers_data?: VoucherTransferData[];
 tours_data?: VoucherTourData[];
 itinerary_data?: VoucherItineraryDayData[];
 observations?: string | null;
 status: 'draft' | 'issued' | 'used' | 'cancelled';
 created_at?: string;
 updated_at?: string;
}

export const VOUCHER_TYPE_LABELS: Record<VoucherType, string> = {
  flight: 'Aéreo / Boarding Pass',
  hotel: 'Hospedagem / Hotel',
  transfer: 'Transfer / Receptivo',
  insurance: 'Seguro Viagem',
  tour: 'Ingresso / Passeio',
  package: 'Pacote Completo',
  activity: 'Atividade / Experiência',
  car_rental: 'Locação de Veículo',
  other: 'Outro Voucher',
};
