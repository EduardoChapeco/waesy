import type { ProposalMediaItem, ProposalWebPageDTO } from "@/lib/tourism/proposal-normalization";
import type { TravelPetDTO } from "@/lib/tourism/pets";
import type { ProposalInternalPricingBreakdown } from "@/lib/travel-pricing";

export interface TravelHighlightCircle {
 id: string;
 label: string;
 imageUrl: string;
}

export interface TravelItineraryDay {
 id: string;
 day: number;
 day_number?: number;
 date?: string;
 period?: string;
 title: string;
 description: string;
 location?: string;
 city?: string;
 hotel_name?: string;
 overnight_city?: string;
 transport?: string;
 transfers?: string[];
 imageUrl?: string;
 images?: string[];
 media?: ProposalMediaItem[];
 videoUrl?: string;
 video_url?: string;
 included_meals?: string[];
 meals_included?: Array<"breakfast" | "lunch" | "dinner">;
 highlights?: string[];
 activities?: string[];
 morning?: string;
 afternoon?: string;
 night?: string;
}

export interface ItineraryDay {
  id?: string;
  day?: string | number;
  day_number?: number;
  date?: string;
  title: string;
  description: string;
  images?: string[];
  activities?: string[];
  imageLayout?: "grid" | "carousel" | "single" | string;
  meals_included?: Array<"breakfast" | "lunch" | "dinner">;
  included_meals?: string[];
  transport?: string;
  transfers?: string[];
  hotel_name?: string;
  city?: string;
  location?: string;
  overnight_city?: string;
  meals?: string[];
  overnight?: string;
  morning?: string;
  afternoon?: string;
  night?: string;
}

export interface TravelNearbyRecommendation {
 id: string;
 title: string;
 category: string;
 distance: string;
 rating?: number;
 imageUrl?: string;
}

export interface TravelWeatherDay {
 day: string;
 icon: "sunny" | "partly_cloudy" | "rainy" | "cloudy";
 temp: string;
}

export interface PaymentConditions {
  accepts_boleto?: boolean;
  boleto_installments?: number;
  has_boleto_downpayment?: boolean;
  boleto_downpayment_type?: "percentage" | "fixed_cents";
  boleto_downpayment_pct?: number;
  boleto_downpayment_fixed_cents?: number;
  first_boleto_due?: string;
  first_boleto_condition?: string;
  custom_terms_text?: string;
 installments_max?: number;
 installments_fee_free?: number;
 accepts_pix?: boolean;
 pix_discount_percent?: number;
 accepts_credit_card?: boolean;
 accepts_bank_transfer?: boolean;
 accepts_financing?: boolean;
 allow_online_gateway_payment?: boolean;
 payment_gateway_url?: string;
 use_store_deposit_rule?: boolean;
 full_payment_before_departure?: boolean;
 deposit_percent?: number;
 deposit_deadline_days?: number;
 balance_deadline_days?: number;
}

export interface FlightDetails {
 // Modalidade Aérea
 departure_airport?: string;
 destination_airport?: string;
 departure_iata?: string;
 arrival_iata?: string;
 airline_name?: string;
 flight_number_out?: string;
 departure_time_out?: string;
 arrival_time_out?: string;
 flight_number_return?: string;
 departure_time_return?: string;
 arrival_time_return?: string;
 transfer_pickup_time?: string;
 transfer_dropoff_time?: string;
 transfer_return_time?: string;

 // Modalidade Terrestre (Ônibus / Van / Transfer Rodoviário)
 bus_company?: string;
 bus_category?: string;
 bus_departure_terminal?: string;
 bus_arrival_terminal?: string;
 bus_departure_time_out?: string;
 bus_arrival_time_out?: string;
 bus_departure_time_return?: string;
 bus_arrival_time_return?: string;
 bus_seat_number?: string;

 // Modalidade Cruzeiro (Marítimo / Fluvial)
 cruise_line?: string;
 ship_name?: string;
 cabin_category?: string;
 embarkation_port?: string;
 disembarkation_port?: string;
 boarding_checkin_time?: string;
 ship_departure_time?: string;
 ship_arrival_time?: string;
 port_taxes_included?: boolean;

 // Modalidade Mista / Multimodal
 mixed_transport_summary?: string;

 // Legacy compat
 origin_airport?: string;
 destination_iata?: string;
 flight_type?: "Direto" | "Com Conexão" | "Fretamento Exclusivo";
 baggage_included?: boolean;
 transfer_included?: boolean;
 flight_duration?: string;
 airline_partner?: string;
}

export interface TravelDestinationDetails {
 name: string;
 region?: string;
 country?: string;
 description?: string;
 iata_gateway?: string;
 flight_summary?: string;
 flight_duration?: string;
 flight_price_estimate?: string;
 weather_forecast?: TravelWeatherDay[];
 gallery_urls?: string[];
 location_name?: string;
 location_region?: string;
 map_coordinates?: { latitude: number; longitude: number };
}

export interface TravelResortDetails {
 name: string;
 handle?: string;
 location?: string;
 verified?: boolean;
 cover_image_url?: string;
 duration_text?: string;
 meal_plan?: string;
 guests_text?: string;
 bio_bullets?: string[];
 badges?: string[];
 highlights?: TravelHighlightCircle[];
 photos?: string[];
}

export interface TravelPricingInstallments {
 max_installments: number;
 installment_cents: number;
 total_cents: number;
 pax_note?: string;
}

export type TransportType = "aereo" | "terrestre" | "cruzeiro" | "misto" | "car";

export interface TravelRoomRates {
  single_cents?: number;
  double_cents?: number;
  triple_cents?: number;
  quad_cents?: number;
  child_cents?: number;
  extra_bed_cents?: number;
}

export interface TravelFlightLeg {
  id?: string;
  type?: "outbound" | "return" | "round_trip";
  leg?: string;
  airline?: string;
  airline_name?: string;
  airline_code?: string;
  flight_number?: string;
  origin?: string;
  origin_iata?: string;
  origin_city?: string;
  destination?: string;
  destination_iata?: string;
  destination_city?: string;
  departure_date?: string;
  arrival_date?: string;
  departure_time?: string;
  arrival_time?: string;
  total_duration?: string;
  duration?: string;
  cabin_class?: string;
  baggage?: string;
  baggage_included?: string | boolean;
  stops?: number;
  stops_count?: number;
  connection_airports?: string[];
  connection_wait?: string;
  layover_duration?: string;
  connection_details?: Array<{
    iata: string;
    city?: string;
    layover_duration?: string;
    notes?: string;
  }>;
  price_cents?: number;
}

export interface TravelHotelStay {
  id?: string;
  hotel_id?: string | null;
  hotel_name?: string;
  name?: string;
  destination?: string;
  check_in?: string;
  check_out?: string;
  checkin_date?: string;
  checkout_date?: string;
  nights_count?: number;
  room_type?: string;
  board_basis?: string;
  stars?: number;
  featured_image_url?: string;
  image_url?: string;
  images?: string[];
  media?: ProposalMediaItem[];
  video_url?: string;
  address?: string;
  description?: string;
  badges?: string[];
  amenities?: string[];
  price_cents?: number;
}

export interface TravelTicketItem {
  id?: string;
  title: string;
  venue?: string;
  ticket_type?: string;
  date?: string;
  valid_until?: string;
  quantity?: number;
  price_cents?: number;
  included?: boolean;
  is_included?: boolean;
  description?: string;
  notes?: string;
  image_url?: string;
}

export interface TravelInsuranceItem {
  id?: string;
  provider: string;
  plan_name: string;
  coverage_medical?: string;
  coverage_baggage?: string;
  start_date?: string;
  end_date?: string;
  travelers_count?: number;
  price_cents?: number;
  included?: boolean;
  is_included?: boolean;
  notes?: string;
}

export interface TravelCarRentalItem {
  id?: string;
  company: string;
  category: string;
  vehicle_model?: string;
  pickup_location?: string;
  dropoff_location?: string;
  pickup_date?: string;
  dropoff_date?: string;
  pickup_time?: string;
  dropoff_time?: string;
  protection_included?: string;
  price_cents?: number;
  included?: boolean;
  is_included?: boolean;
  notes?: string;
}

export interface TravelBusSegmentItem {
  id?: string;
  company: string;
  seat_class?: string;
  origin: string;
  destination: string;
  departure_date?: string;
  departure_time?: string;
  arrival_date?: string;
  arrival_time?: string;
  boarding_point?: string;
  dropoff_point?: string;
  price_cents?: number;
  included?: boolean;
  is_included?: boolean;
  notes?: string;
}

export interface TravelPackageOption {
  id: string;
  name: string;
  badge?: string;
  hotel_name?: string;
  hotel_stars?: number;
  room_type?: string;
  board_basis?: string;
  price_cents: number;
  price_per_person_cents?: number;
  highlights?: string[];
  notes?: string;
  is_recommended?: boolean;
}

export interface TravelBusFleetConfig {
  bus_company_name?: string;
  vehicle_layout?: string;
  total_seats?: number;
  seat_map_enabled?: boolean;
  driver_name?: string;
  bus_plate?: string;
}

export interface TravelPackageData {
 destination: TravelDestinationDetails;
 resort: TravelResortDetails;
 inclusions: string[];
 exclusions?: string[];
 itinerary_days: TravelItineraryDay[];
 itinerary?: TravelItineraryDay[];
 recommendations?: TravelNearbyRecommendation[];
 flight_details?: FlightDetails;
 flights?: TravelFlightLeg[];
 hotels?: TravelHotelStay[];
 transfers?: Array<{
   id?: string;
   type?: string;
   name?: string;
   title?: string;
   kind?: string;
   vehicle?: string;
   route?: string;
   date?: string;
   is_private?: boolean;
   included?: boolean;
   add_to_quote?: boolean;
   price_cents?: number;
   notes?: string;
 }>;
 cruises?: Array<Record<string, any>>;
 tours?: Array<{
   id?: string;
   title: string;
   description?: string;
   duration?: string;
   date?: string;
   price_cents?: number;
   included?: boolean;
   add_to_quote?: boolean;
   image_url?: string;
   images?: string[];
   media?: ProposalMediaItem[];
   video_url?: string;
 }>;
 media?: ProposalMediaItem[];
 web_page_config?: ProposalWebPageDTO | null;
 origin_city?: string;
 boarding_points?: Array<string | { city?: string; time?: string; location?: string }>;
 installments?: TravelPricingInstallments;
 payment_conditions?: PaymentConditions;
 story_highlights?: TravelHighlightCircle[];
 /** Tipo modal do transporte: aereo (padrão), terrestre (ônibus/van), cruzeiro (marítimo) ou misto. */
 transport_type?: TransportType;
 departure_options?: any[];
 lodgings?: any[];
 room_rates?: TravelRoomRates;
 boarding_requirements?: string[];
 cancellation_policy?: string;
 special_notes?: string;
 important_notes?: string[];
 regulatory_custom_note?: string;
 regulatory_overrides?: Record<string, any>;
 visibility_mode?: "public" | "unlisted" | "private";
 is_custom_quote?: boolean;
 adults_count?: number;
 children_count?: number;
 children_max_age?: number;
 travel_start_date?: string;
 travel_end_date?: string;
 valid_until?: string;
 currency?: "BRL" | "USD" | "EUR";
 exchange_rate?: number | null;
 boarding_tax_cents?: number;
 other_taxes_cents?: number;
 discount_cents?: number;
 internal_pricing?: ProposalInternalPricingBreakdown | null;
 tickets?: TravelTicketItem[];
 insurances?: TravelInsuranceItem[];
 car_rentals?: TravelCarRentalItem[];
 bus_segments?: TravelBusSegmentItem[];
 bus_fleet_config?: TravelBusFleetConfig;
 pets?: TravelPetDTO[];
 pet_friendly?: boolean;
 options?: TravelPackageOption[];
 booking_mode?: "whatsapp" | "direct" | "hybrid";
 allow_shared_rooms?: boolean;
 single_supplement_cents?: number;
 policies_config?: {
   hotel_policies?: string;
   air_policies?: string;
   transfer_tour_policies?: string;
   car_rental_policies?: string;
   local_hotel_fees?: string;
   minor_travel_policy?: string;
   booking_emission_deadline?: string;
   penalty_tiers?: Array<{
     days_before_min?: number;
     days_before_max?: number;
     penalty_percent?: number;
     description?: string;
   }>;
 } | null;
 portal_content?: {
   welcome_note?: string;
   portal_tips?: string[];
 } | null;
 operator_campaign?: string;
 disclaimer_type?: string;
 ai_sales_advisor_enabled?: boolean;
 ai_sales_advisor_prompt?: string;
}

export const DEFAULT_TRAVEL_INCLUSIONS_PRESETS = [
 { id: "flight", label: "Voo Ida e Volta", emoji: "\u2708\uFE0F" },
 { id: "hotel", label: "Hospedagem Selecionada", emoji: "\uD83C\uDFE8" },
 { id: "all_inclusive", label: "Regime All Inclusive", emoji: "\uD83C\uDF79" },
 { id: "full_board", label: "Pens\u00E3o Completa (3 Refei\u00E7\u00F5es)", emoji: "\uD83C\uDF7D\uFE0F" },
 { id: "breakfast", label: "Caf\u00E9 da Manh\u00E3 no Hotel", emoji: "\u2615" },
 { id: "transfer", label: "Transfer Aeroporto / Hotel (In/Out)", emoji: "\uD83D\uDE90" },
 { id: "city_tour", label: "City Tour Hist\u00F3rico", emoji: "\uD83D\uDDFA\uFE0F" },
 { id: "insurance", label: "Seguro Viagem Completo", emoji: "\uD83D\uDEE1\uFE0F" },
 { id: "tickets", label: "Ingressos de Passeios Inclusos", emoji: "\uD83C\uDF9F\uFE0F" },
 { id: "guide", label: "Guia Especializado Local", emoji: "\uD83D\uDC68\u200D\u2708\uFE0F" },
 { id: "beach_access", label: "Acesso P\u00E9 na Areia Privativo", emoji: "\uD83C\uDFD6\uFE0F" },
 { id: "baggage", label: "Bagagem Despachada 23kg", emoji: "\uD83E\uDDF3" },
];

export const DEFAULT_TRAVEL_EXCLUSIONS_PRESETS = [
 { id: "extras", label: "Despesas Pessoais e Frigobar", emoji: "\uD83D\uDCB3" },
 { id: "meals_out", label: "Refei\u00E7\u00F5es N\u00E3o Mencionadas", emoji: "\uD83C\uDF7D\uFE0F" },
 { id: "drinks_out", label: "Bebidas Alco\u00F3licas Premium Fora do Regime", emoji: "\uD83C\uDF77" },
 { id: "tours_opt", label: "Passeios Opcionais / Ecoturismo", emoji: "\u26F5" },
 { id: "local_tax", label: "Taxas Tur\u00EDsticas Municipais Locais", emoji: "\uD83C\uDFDB\uFE0F" },
 { id: "tips", label: "Gorjetas para Carregadores e Guias", emoji: "\uD83D\uDCB5" },
 { id: "early_checkin", label: "Check-in Antecipado ou Late Check-out", emoji: "\u23F0" },
];

export const CANONICAL_AIRLINES = [
 "LATAM Airlines",
 "Gol Linhas A\u00E9reas",
 "Azul Linhas A\u00E9reas",
 "TAP Air Portugal",
 "Air France",
 "American Airlines",
 "Copa Airlines",
 "Fretamento Exclusivo",
 "A Confirmar com a Ag\u00EAncia",
];

export const CANONICAL_CRUISE_LINES = [
 "MSC Cruzeiros",
 "Costa Cruzeiros",
 "Royal Caribbean International",
 "Norwegian Cruise Line",
 "Celebrity Cruises",
 "Princess Cruises",
 "Disney Cruise Line",
 "Fretamento Fluvial Especial",
 "Outra Companhia Marítima",
];

export const CANONICAL_BUS_CATEGORIES = [
 "Leito Cama (Prime / 180°)",
 "Leito Total",
 "Semi-Leito Especial",
 "Executivo Conforto",
 "Van Executiva VIP",
 "Ônibus Convencional",
];

export const CANONICAL_CABIN_CATEGORIES = [
 "Cabine Interna (Standard)",
 "Cabine Externa com Vista para o Mar",
 "Cabine com Varanda Privativa",
 "Suíte Áurea / Luxo",
 "MSC Yacht Club / Área VIP Exclusiva",
];
