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
 photo_url?: string | null;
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
 start_time?: string;
 pickup_time?: string;
 end_time?: string;
 duration?: string;
 location?: string;
 address?: string;
 city?: string;
 meeting_point?: string;
 supplier?: string;
 contact_name?: string;
 contact_phone?: string;
 confirmation_code?: string;
 description?: string;
 full_itinerary?: string;
 inclusions?: string[];
 exclusions?: string[];
 recommendations?: string[];
 assigned_room_numbers?: string[];
 assigned_passenger_names?: string[];
 notes?: string;
 photo_url?: string | null;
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
 is_released_to_client?: boolean;
 public_token?: string | null;
 source_table?: 'tourism_vouchers' | 'travel_vouchers';
 created_at?: string;
 updated_at?: string;
}

export const VOUCHER_TYPE_LABELS: Record<VoucherType, string> = {
  flight: 'Passagem Aérea / Reserva',
  hotel: 'Hospedagem / Hotel',
  transfer: 'Transfer / Receptivo',
  insurance: 'Seguro Viagem',
  tour: 'Ingresso / Passeio',
  package: 'Pacote Completo',
  activity: 'Atividade / Experiência',
  car_rental: 'Locação de Veículo',
  other: 'Outro Voucher',
};

export type VoucherPdfTemplateId = 'a4-boarding' | 'editorial-clean' | 'executive-dark' | 'story-916';
export type VoucherWebThemePreset = 'editorial' | 'modern' | 'boutique' | 'dark';
export type VoucherHeroLayout = 'split' | 'immersive' | 'gallery_mosaic_3' | 'minimal';
export type VoucherCanvasFormat = 'a4-portrait' | 'story-916' | 'a4-landscape';

export interface VoucherMediaItem {
  url: string;
  caption?: string;
  type?: 'image' | 'video';
}

export interface VoucherRuleItem {
  title: string;
  description: string;
  badge?: string;
  highlight?: boolean;
}

export interface VoucherEmergencyContact {
  name: string;
  phone: string;
  category?: string;
  whatsapp?: boolean;
  is24h?: boolean;
}

export interface VoucherInsuranceData {
  provider?: string;
  policy_number?: string;
  emergency_phone?: string;
  coverage_details?: string;
  studio_config?: VoucherStudioConfig;
}

export interface VoucherStudioConfig {
  pdf_template?: VoucherPdfTemplateId;
  theme_preset?: VoucherWebThemePreset;
  hero_layout?: VoucherHeroLayout;
  brand_color?: string | null;
  canvas_bg_color?: string | null;
  font_preset?: string | null;
  canvas_format?: VoucherCanvasFormat;
  general_locator?: string | null;
  subtitle?: string | null;
  traveler_notes?: string | null;
  media_gallery?: VoucherMediaItem[];
  rules?: VoucherRuleItem[];
  destination_tips?: string[];
  local_emergency_contacts?: VoucherEmergencyContact[];
  hidden_sections?: string[];
  show_qr_code?: boolean;
  is_web_published?: boolean;
  travel_start_date?: string | null;
  travel_end_date?: string | null;
}

export interface VoucherStudioDTO {
  id: string;
  store_id: string;
  trip_id?: string | null;
  source_table: 'tourism_vouchers' | 'travel_vouchers';
  public_token?: string | null;
  voucher_code: string;
  voucher_type: string;
  template: VoucherPdfTemplateId;
  destination: string;
  cover_image_url?: string | null;
  passengers: VoucherPassengerData[];
  flights: VoucherFlightData[];
  hotels: VoucherHotelData[];
  transfers: VoucherTransferData[];
  tours: VoucherTourData[];
  itinerary: VoucherItineraryDayData[];
  emergency_contacts: VoucherEmergencyContact[];
  insurance: VoucherInsuranceData;
  observations?: string | null;
  studio_config: VoucherStudioConfig;
  trip?: {
    id: string;
    trip_number?: string | null;
    title?: string | null;
    destination_city?: string | null;
    client_name?: string | null;
    travel_start_date?: string | null;
    travel_end_date?: string | null;
  } | null;
  store?: {
    id: string;
    name: string;
    slug?: string | null;
    logo_url?: string | null;
    whatsapp_phone?: string | null;
    brand_color?: string | null;
  } | null;
  created_at?: string;
  updated_at?: string;
}
