import React from 'react';
import { Plane, Building2, Car, CheckCircle2, Calendar, Ticket } from 'lucide-react';
import type { TravelVoucherDTO } from '@/types/travel-vouchers';
import { generateQrCodeDataUri } from '@/lib/qr-code';

interface TemplateVoucherA4Props {
  voucher: Partial<TravelVoucherDTO>;
  agencyName?: string;
  agencyLogo?: string;
}

export function TemplateVoucherA4({
  voucher,
  agencyName = 'Agência Emissora',
}: TemplateVoucherA4Props) {
  const flightsList = Array.isArray(voucher.flights_data) && voucher.flights_data.length > 0
    ? voucher.flights_data
    : (voucher.flight_data && Object.keys(voucher.flight_data).length > 0 ? [voucher.flight_data] : []);
  const hotelsList = Array.isArray(voucher.hotels_data) && voucher.hotels_data.length > 0
    ? voucher.hotels_data
    : (voucher.hotel_data && Object.keys(voucher.hotel_data).length > 0 ? [voucher.hotel_data] : []);
  const transfersList = Array.isArray(voucher.transfers_data) && voucher.transfers_data.length > 0
    ? voucher.transfers_data
    : (voucher.transfer_data && Object.keys(voucher.transfer_data).length > 0 ? [voucher.transfer_data] : []);
  const toursList = Array.isArray(voucher.tours_data) ? voucher.tours_data : [];
  const itineraryList = Array.isArray(voucher.itinerary_data) ? voucher.itinerary_data : [];
  const voucherCode = voucher.voucher_number || 'VCH-2026-0001';
  const qrUri = generateQrCodeDataUri(voucherCode, { border: 1 });

  return (
    <div
      id="voucher-a4-canvas"
      className="a4-page w-full max-w-3xl min-h-screen bg-card text-card-foreground p-8 sm:p-10 font-sans flex flex-col justify-between border border-border/80 mx-auto"
    >
      {/* ── 1. CABEÇALHO DO VOUCHER ── */}
      <div className="border-b-2 border-foreground/80 pb-6 flex items-start justify-between">
        <div className="space-y-1">
          <span className="text-xs font-mono font-bold tracking-widest text-primary uppercase">
            Voucher Oficial de Viagem e Confirmação de Reserva
          </span>
          <h1 className="text-2xl font-extrabold uppercase text-foreground leading-tight">
            {voucher.title || 'Cartão de Embarque'}
          </h1>
          <p className="text-xs text-muted-foreground">{agencyName}</p>
        </div>

        <div className="text-right space-y-1">
          <span className="text-xs font-mono text-muted-foreground block">Nº DO VOUCHER</span>
          <p className="text-lg font-mono font-black text-foreground">{voucherCode}</p>
          <span className="inline-block px-3 py-1 rounded-full text-xs font-bold bg-primary/10 text-primary border border-primary/20">
            CONFIRMADO / EMITIDO
          </span>
        </div>
      </div>

      {/* ── 2. DADOS DO PASSAGEIRO TITULAR ── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-5 rounded-lg bg-muted/40 border border-border/80 my-4 text-xs">
        <div>
          <span className="text-xs font-mono text-muted-foreground uppercase block">PASSAGEIRO TITULAR</span>
          <p className="font-bold text-sm text-foreground">{voucher.passenger_name || 'Nome do Passageiro'}</p>
        </div>
        <div>
          <span className="text-xs font-mono text-muted-foreground uppercase block">DOCUMENTO / CPF</span>
          <p className="font-mono font-bold text-sm text-foreground">{voucher.passenger_document || '000.000.000-00'}</p>
        </div>
        <div>
          <span className="text-xs font-mono text-muted-foreground uppercase block">STATUS DA EMISSÃO</span>
          <p className="font-bold text-sm text-emerald-600 flex items-center gap-1">
            <CheckCircle2 className="size-4 shrink-0" /> Válido para Apresentação
          </p>
        </div>
      </div>

      {/* ── 3. VOOS E TRECHOS AÉREOS (1:N) ── */}
      {flightsList.length > 0 && (
        <div className="space-y-3 my-4">
          <div className="flex items-center gap-2 text-primary font-bold text-xs uppercase tracking-wider">
            <Plane className="size-4" /> Dados dos Voos e Trechos Aéreos ({flightsList.length})
          </div>
          {flightsList.map((f, idx) => (
            <div key={idx} className="p-5 rounded-lg bg-card border-2 border-dashed border-border/80 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <span className="text-xs text-muted-foreground block">COMPANHIA</span>
                  <p className="font-bold text-sm text-foreground">{f.airline || 'Companhia Aérea'}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">Nº VOO</span>
                  <p className="font-mono font-bold text-sm text-foreground">{f.flightNumber || f.flight_number || '-'}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">ORIGEM</span>
                  <p className="font-mono font-bold text-sm text-foreground">{f.origin || '-'}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">DESTINO</span>
                  <p className="font-mono font-bold text-sm text-foreground">{f.destination || '-'}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs border-t border-border/60 pt-4">
                <div>
                  <span className="text-xs text-muted-foreground block">EMBARQUE / SAÍDA</span>
                  <p className="font-mono font-bold text-sm text-foreground">
                    {(f.departureDate || f.date) ? `${f.departureDate || f.date} ` : ''}{f.departureTime || f.departure_time || '-'}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">PORTÃO / TERMINAL</span>
                  <p className="font-mono font-bold text-sm text-foreground">
                    {f.gate || '-'} / T{f.terminal || '-'}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">ASSENTO / LOC</span>
                  <p className="font-mono font-bold text-sm text-primary">{f.locator || f.seat || '-'}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">FRANQUIA BAGAGEM</span>
                  <p className="font-medium text-xs text-foreground">{f.baggage || 'Sob Consulta'}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── 4. HOSPEDAGENS E CHECK-IN (1:N) ── */}
      {hotelsList.length > 0 && (
        <div className="space-y-3 my-4">
          <div className="flex items-center gap-2 text-primary font-bold text-xs uppercase tracking-wider">
            <Building2 className="size-4" /> Hospedagens Confirmadas ({hotelsList.length})
          </div>
          {hotelsList.map((h, idx) => (
            <div key={idx} className="p-5 rounded-lg bg-card border-2 border-dashed border-border/80 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-xs text-muted-foreground block">HOTEL / RESORT</span>
                  <p className="font-bold text-sm text-foreground">{h.hotelName || h.name || 'Hospedagem Confirmada'}</p>
                  {h.city && <p className="text-xs text-muted-foreground">{h.city}</p>}
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">CATEGORIA QUARTO</span>
                  <p className="font-medium text-xs text-foreground">{h.roomType || h.room_type || 'Sob Consulta'}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">REGIME DE ALIMENTAÇÃO</span>
                  <p className="font-bold text-xs text-primary">{h.boardBasis || h.meal_plan || 'Sob Consulta'}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs border-t border-border/60 pt-4">
                <div>
                  <span className="text-xs text-muted-foreground block">CHECK-IN</span>
                  <p className="font-mono font-bold text-sm text-foreground">{h.checkInDate || h.checkIn || h.checkin || '-'}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">CHECK-OUT</span>
                  <p className="font-mono font-bold text-sm text-foreground">{h.checkOutDate || h.checkOut || h.checkout || '-'}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">CÓDIGO DE RESERVA HOTEL</span>
                  <p className="font-mono font-bold text-sm text-foreground">
                    {h.confirmationCode || h.confirmation || voucherCode}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── 5. TRANSFERS & RECEPTIVOS (1:N) ── */}
      {transfersList.length > 0 && (
        <div className="space-y-3 my-4">
          <div className="flex items-center gap-2 text-primary font-bold text-xs uppercase tracking-wider">
            <Car className="size-4" /> Transfers e Receptivos ({transfersList.length})
          </div>
          {transfersList.map((t, idx) => (
            <div key={idx} className="p-4 rounded-lg bg-card border-2 border-dashed border-border/80">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-xs text-muted-foreground block">SERVIÇO / VEÍCULO</span>
                  <p className="font-bold text-sm text-foreground">{t.name || t.type || t.vehicleType || 'Transfer'}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">ORIGEM</span>
                  <p className="font-medium text-xs text-foreground">{t.pickupLocation || t.origin || '-'}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">DESTINO</span>
                  <p className="font-medium text-xs text-foreground">{t.dropoffLocation || t.destination || '-'}</p>
                </div>
                <div>
                  <span className="text-xs text-muted-foreground block">DATA / HORÁRIO</span>
                  <p className="font-mono font-bold text-xs text-primary">
                    {t.date ? `${t.date} ` : ''}{t.pickupTime || t.pickup_time || 'A combinar'}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── 5.1 PASSEIOS & INGRESSOS (1:N) ── */}
      {toursList.length > 0 && (
        <div className="space-y-2 my-4">
          <div className="flex items-center gap-2 text-primary font-bold text-xs uppercase tracking-wider">
            <Ticket className="size-4" /> Passeios e Experiências ({toursList.length})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {toursList.map((tour, idx) => (
              <div key={idx} className="p-3 rounded-lg bg-muted/30 border border-border/80 text-xs">
                <p className="font-bold text-foreground">{tour.title}</p>
                <p className="text-muted-foreground">
                  {[tour.date, tour.location, tour.duration].filter(Boolean).join(' · ') || 'Confirmado'}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── 5.2 ROTEIRO DIA A DIA DO CIRCUITO ── */}
      {itineraryList.length > 0 && (
        <div className="space-y-3 my-4">
          <div className="flex items-center gap-2 text-primary font-bold text-xs uppercase tracking-wider">
            <Calendar className="size-4" /> Cronograma Dia a Dia ({itineraryList.length} dias)
          </div>
          <div className="space-y-2">
            {itineraryList.map((day, idx) => (
              <div key={idx} className="p-3 rounded-lg bg-muted/20 border border-border/80 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-foreground">
                    Dia {day.day_number || idx + 1}: {day.title}
                  </span>
                  {(day.date || day.city) && (
                    <span className="font-mono text-muted-foreground">
                      {[day.city, day.date].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </div>
                {day.description && <p className="text-muted-foreground whitespace-pre-line">{day.description}</p>}
                {(day.hotel_name || (day.included_meals && day.included_meals.length > 0)) && (
                  <p className="text-xs font-medium text-primary">
                    {day.hotel_name ? `Pernoite: ${day.hotel_name}` : ''}
                    {day.hotel_name && day.included_meals?.length ? ' · ' : ''}
                    {day.included_meals?.length ? `Refeições: ${day.included_meals.join(', ')}` : ''}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── 6. QR CODE & VALIDAÇÃO CRIPTOGRÁFICA ── */}
      <div className="p-6 rounded-lg bg-muted/60 border border-border/80 flex items-center justify-between mt-auto">
        <div className="space-y-1">
          <span className="text-xs font-mono tracking-widest text-primary uppercase font-bold">
            Validação Criptográfica Digital
          </span>
          <h4 className="text-sm font-bold text-foreground">Apresente este voucher no balcão de atendimento</h4>
          <p className="text-xs text-muted-foreground max-w-md">
            Documento com hash SHA-256 e conferência em tempo real via sistema Waesy Travel.
          </p>
        </div>

        <div className="p-3 bg-card rounded-lg border border-border text-center space-y-1">
          {qrUri ? (
            <img src={qrUri} alt="QR Code de Validação" className="size-16 mx-auto pointer-events-none" />
          ) : (
            <div className="size-16 bg-muted rounded flex items-center justify-center text-xs font-mono">QR</div>
          )}
          <span className="text-xs font-mono font-bold block text-muted-foreground">{voucherCode}</span>
        </div>
      </div>

      {/* ── 7. RODAPÉ INSTITUCIONAL ── */}
      <div className="border-t border-border/80 pt-4 text-center text-xs text-muted-foreground font-mono">
        Plantão Emergencial 24h da Agência: (49) 99999-9999 · Atendimento Nacional e Internacional
      </div>
    </div>
  );
}
export default TemplateVoucherA4;
