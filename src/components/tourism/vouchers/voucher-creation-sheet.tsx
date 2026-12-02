import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Plane, Building2, Car, Ticket, Calendar, User, CheckCircle2, Loader2, Plus, Trash2, Layers } from "lucide-react";
import { toast } from "sonner";
import { createTravelVoucher, updateTravelVoucher } from "@/services/travel-vouchers.functions";
import type {
  TravelVoucherDTO,
  VoucherFlightData,
  VoucherHotelData,
  VoucherItineraryDayData,
  VoucherTransferData,
  VoucherType,
} from "@/types/travel-vouchers";
import { cn } from "@/lib/utils";

export interface VoucherCreationSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
  storeId?: string;
  defaultType?: VoucherType;
  initialVoucher?: TravelVoucherDTO | null;
}

export function VoucherCreationSheet({
  open,
  onOpenChange,
  onSuccess,
  storeId,
  defaultType = "flight",
  initialVoucher,
}: VoucherCreationSheetProps) {
  const isEditing = Boolean(initialVoucher?.id);
  const [voucherType, setVoucherType] = useState<VoucherType>(defaultType);
  const [tripId, setTripId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [passengerName, setPassengerName] = useState("");
  const [passengerDocument, setPassengerDocument] = useState("");
  const [extraPassengers, setExtraPassengers] = useState<Array<{ name: string; document?: string; seat?: string }>>([]);

  // Flight Fields
  const [airline, setAirline] = useState("");
  const [flightNumber, setFlightNumber] = useState("");
  const [originAirport, setOriginAirport] = useState("");
  const [destinationAirport, setDestinationAirport] = useState("");
  const [departureDate, setDepartureDate] = useState("");
  const [departureTime, setDepartureTime] = useState("");
  const [seat, setSeat] = useState("");
  const [cabinClass, setCabinClass] = useState("Econômica");
  const [baggage, setBaggage] = useState("");

  // Hotel Fields
  const [hotelName, setHotelName] = useState("");
  const [checkInDate, setCheckInDate] = useState("");
  const [checkOutDate, setCheckOutDate] = useState("");
  const [roomType, setRoomType] = useState("");
  const [boardBasis, setBoardBasis] = useState("");
  const [hotelConfirmation, setHotelConfirmation] = useState("");

  // Transfer Fields
  const [transferVehicle, setTransferVehicle] = useState("Van Executiva");
  const [pickupLocation, setPickupLocation] = useState("Aeroporto");
  const [dropoffLocation, setDropoffLocation] = useState("Hotel");
  const [transferDate, setTransferDate] = useState("");
  const [pickupTime, setPickupTime] = useState("");
  const [driverContact, setDriverContact] = useState("");

  // Notes
  const [notes, setNotes] = useState("");

  // Multi-item circuit arrays (1:N)
  const [extraFlights, setExtraFlights] = useState<VoucherFlightData[]>([]);
  const [extraHotels, setExtraHotels] = useState<VoucherHotelData[]>([]);
  const [extraTransfers, setExtraTransfers] = useState<VoucherTransferData[]>([]);
  const [toursData, setToursData] = useState<Array<{ title: string; date?: string; time?: string; meetingPoint?: string }>>([]);
  const [itineraryDays, setItineraryDays] = useState<VoucherItineraryDayData[]>([]);

  const resetForm = () => {
    setVoucherType(defaultType);
    setTripId("");
    setTitle("");
    setPassengerName("");
    setPassengerDocument("");
    setExtraPassengers([]);
    setAirline("");
    setFlightNumber("");
    setOriginAirport("");
    setDestinationAirport("");
    setDepartureDate("");
    setDepartureTime("");
    setSeat("");
    setCabinClass("Econômica");
    setBaggage("");
    setHotelName("");
    setCheckInDate("");
    setCheckOutDate("");
    setRoomType("");
    setBoardBasis("");
    setHotelConfirmation("");
    setTransferVehicle("Van Executiva");
    setPickupLocation("Aeroporto");
    setDropoffLocation("Hotel");
    setTransferDate("");
    setPickupTime("");
    setDriverContact("");
    setNotes("");
    setExtraFlights([]);
    setExtraHotels([]);
    setExtraTransfers([]);
    setToursData([]);
    setItineraryDays([]);
  };

  useEffect(() => {
    if (!open) return;
    if (initialVoucher) {
      setVoucherType((initialVoucher.voucher_type as VoucherType) || defaultType);
      setTripId(initialVoucher.trip_id || "");
      setTitle(initialVoucher.title || "");
      setPassengerName(initialVoucher.passenger_name || "");
      setPassengerDocument(initialVoucher.passenger_document || "");
      const paxArr = Array.isArray((initialVoucher as any).passengers_data)
        ? (initialVoucher as any).passengers_data
        : [];
      setExtraPassengers(paxArr.length > 1 ? paxArr.slice(1) : []);
      const fd = (initialVoucher.flight_data || {}) as Record<string, any>;
      setAirline(fd.airline || "");
      setFlightNumber(fd.flightNumber || "");
      setOriginAirport(fd.origin || "");
      setDestinationAirport(fd.destination || "");
      setDepartureDate(fd.departureDate || fd.date || "");
      setDepartureTime(fd.departureTime || "");
      setSeat(fd.seat || "");
      setCabinClass(fd.cabinClass || "Econômica");
      setBaggage(fd.baggage || "");

      const hd = (initialVoucher.hotel_data || {}) as Record<string, any>;
      setHotelName(hd.hotelName || "");
      setCheckInDate(hd.checkIn || hd.checkInDate || "");
      setCheckOutDate(hd.checkOut || hd.checkOutDate || "");
      setRoomType(hd.roomType || "");
      setBoardBasis(hd.boardBasis || "");
      setHotelConfirmation(hd.confirmationCode || "");

      const td = (initialVoucher.transfer_data || {}) as Record<string, any>;
      setTransferVehicle(td.vehicleType || "Van Executiva");
      setPickupLocation(td.pickupLocation || "Aeroporto");
      setDropoffLocation(td.dropoffLocation || "Hotel");
      setTransferDate(td.date || "");
      setPickupTime(td.pickupTime || "");
      setDriverContact(td.driverContact || "");
      setNotes(initialVoucher.observations || fd.notes || hd.notes || td.notes || "");
      setExtraFlights(Array.isArray(initialVoucher.flights_data) ? initialVoucher.flights_data.slice(1) : []);
      setExtraHotels(Array.isArray(initialVoucher.hotels_data) ? initialVoucher.hotels_data.slice(1) : []);
      setExtraTransfers(Array.isArray(initialVoucher.transfers_data) ? initialVoucher.transfers_data.slice(1) : []);
      setToursData(Array.isArray((initialVoucher as any).tours_data) ? (initialVoucher as any).tours_data : []);
      setItineraryDays(Array.isArray(initialVoucher.itinerary_data) ? initialVoucher.itinerary_data : []);
    } else {
      resetForm();
    }
  }, [open, initialVoucher, defaultType]);

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!passengerName.trim()) throw new Error("Nome do passageiro é obrigatório.");

      let defaultTitle = title.trim();
      if (!defaultTitle) {
        if (voucherType === "flight") defaultTitle = `Cartão de Embarque: ${airline} (${originAirport} -> ${destinationAirport})`;
        else if (voucherType === "hotel") defaultTitle = `Voucher de Hospedagem: ${hotelName || "Hotel & Resort"}`;
        else if (voucherType === "transfer") defaultTitle = `Voucher de Transfer: ${pickupLocation} -> ${dropoffLocation}`;
        else defaultTitle = `Voucher Oficial de Serviço`;
      }

      const isPackage = voucherType === "package";
      const hasFlightFields = Boolean(airline || flightNumber || originAirport || destinationAirport);
      const hasHotelFields = Boolean(hotelName || checkInDate || checkOutDate);
      const hasTransferFields = Boolean(pickupLocation || dropoffLocation || pickupTime);

      const primaryFlight = (voucherType === "flight" || (isPackage && hasFlightFields)) ? {
        airline,
        flightNumber,
        origin: originAirport,
        destination: destinationAirport,
        departureDate,
        departureTime,
        seat: seat || "Assento no Check-in",
        cabinClass,
        baggage,
        notes,
      } : undefined;

      const primaryHotel = (voucherType === "hotel" || (isPackage && hasHotelFields)) ? {
        hotelName,
        checkIn: checkInDate,
        checkInDate,
        checkOut: checkOutDate,
        checkOutDate,
        roomType,
        boardBasis,
        confirmationCode: hotelConfirmation,
        notes,
      } : undefined;

      const primaryTransfer = (voucherType === "transfer" || (isPackage && hasTransferFields)) ? {
        vehicleType: transferVehicle,
        pickupLocation,
        dropoffLocation,
        date: transferDate,
        pickupTime,
        driverContact,
        notes,
      } : undefined;

      const passengers_data = [
        { name: passengerName.trim(), document: passengerDocument.trim() || undefined, seat: seat || undefined },
        ...extraPassengers.filter((p) => p.name.trim().length > 0),
      ];
      const flights_data = [
        ...(primaryFlight ? [primaryFlight] : []),
        ...extraFlights.filter((f) => f.airline || f.flightNumber || f.origin || f.destination),
      ];
      const hotels_data = [
        ...(primaryHotel ? [primaryHotel] : []),
        ...extraHotels.filter((h) => h.hotelName || h.name),
      ];
      const transfers_data = [
        ...(primaryTransfer ? [primaryTransfer] : []),
        ...extraTransfers.filter((t) => t.pickupLocation || t.dropoffLocation || t.name),
      ];
      const tours_data = toursData.filter((t) => t.title.trim().length > 0);
      const itinerary_data = itineraryDays
        .filter((d) => d.title?.trim() || d.description?.trim())
        .map((d, idx) => ({ ...d, day_number: d.day_number || idx + 1 }));

      if (isEditing && initialVoucher?.id) {
        return updateTravelVoucher({
          data: {
            id: initialVoucher.id,
            trip_id: tripId.trim() || null,
            voucher_type: voucherType,
            title: defaultTitle,
            passenger_name: passengerName.trim(),
            passenger_document: passengerDocument.trim() || null,
            flight_data: flights_data[0] || {},
            hotel_data: hotels_data[0] || {},
            transfer_data: transfers_data[0] || {},
            passengers_data,
            flights_data,
            hotels_data,
            transfers_data,
            tours_data,
            itinerary_data,
            observations: notes.trim() || null,
          },
        });
      }

      return createTravelVoucher({
        data: {
          store_id: storeId,
          trip_id: tripId.trim() || null,
          voucher_type: voucherType,
          title: defaultTitle,
          passenger_name: passengerName.trim(),
          passenger_document: passengerDocument.trim() || null,
          flight_data: flights_data[0] || {},
          hotel_data: hotels_data[0] || {},
          transfer_data: transfers_data[0] || {},
          passengers_data,
          flights_data,
          hotels_data,
          transfers_data,
          tours_data,
          itinerary_data,
          observations: notes.trim() || null,
        },
      });
    },
    onSuccess: () => {
      toast.success(isEditing ? "Voucher atualizado com sucesso!" : "Voucher oficial emitido com sucesso!");
      resetForm();
      onOpenChange(false);
      onSuccess?.();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao salvar voucher.");
    },
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        size="wide"
        className="w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl xl:max-w-6xl p-0 flex flex-col bg-background border-l border-border/80 overflow-hidden overscroll-contain"
      >
        <SheetHeader className="p-6 pb-4 border-b border-border/60 bg-muted/20 shrink-0">
          <div className="flex items-center gap-2 mb-1">
            <Badge variant="outline" className="text-xs font-mono font-bold bg-primary/10 text-primary border-primary/20">
              Boarding Pass e Voucher
            </Badge>
          </div>
          <SheetTitle className="text-lg font-black tracking-tight text-foreground flex items-center gap-2">
            <Ticket className="size-5 text-primary" />
            <span>{isEditing ? `Editar Voucher ${initialVoucher?.voucher_number || ""}` : "Emitir Voucher Oficial"}</span>
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            Gere um voucher personalizado com QR Code de validação, dados de reserva e cartão de embarque.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
          {/* 1. SELETOR DE MODALIDADE DE VOUCHER */}
          <div className="space-y-2">
            <Label className="text-xs font-semibold">Tipo de Documento / Serviço</Label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => setVoucherType("flight")}
                className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11", 
                  "p-3 rounded-lg border flex flex-col items-center gap-2 transition-colors duration-200 cursor-pointer text-center",
                  voucherType === "flight"
                    ? "border-primary bg-primary/10 text-primary font-bold shadow-2xs"
                    : "border-border/70 hover:bg-muted/40 text-muted-foreground"
                )}
              >
                <Plane className="size-4" />
                <span className="text-2xs">Aéreo / Voo</span>
              </button>

              <button
                type="button"
                onClick={() => setVoucherType("hotel")}
                className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11", 
                  "p-3 rounded-lg border flex flex-col items-center gap-2 transition-colors duration-200 cursor-pointer text-center",
                  voucherType === "hotel"
                    ? "border-primary bg-primary/10 text-primary font-bold shadow-2xs"
                    : "border-border/70 hover:bg-muted/40 text-muted-foreground"
                )}
              >
                <Building2 className="size-4" />
                <span className="text-2xs">Hospedagem</span>
              </button>

              <button
                type="button"
                onClick={() => setVoucherType("transfer")}
                className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11", 
                  "p-3 rounded-lg border flex flex-col items-center gap-2 transition-colors duration-200 cursor-pointer text-center",
                  voucherType === "transfer"
                    ? "border-primary bg-primary/10 text-primary font-bold shadow-2xs"
                    : "border-border/70 hover:bg-muted/40 text-muted-foreground"
                )}
              >
                <Car className="size-4" />
                <span className="text-2xs">Transfer</span>
              </button>

              <button
                type="button"
                onClick={() => setVoucherType("package")}
                className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11", 
                  "p-3 rounded-lg border flex flex-col items-center gap-2 transition-colors duration-200 cursor-pointer text-center",
                  voucherType === "package"
                    ? "border-primary bg-primary/10 text-primary font-bold shadow-2xs"
                    : "border-border/70 hover:bg-muted/40 text-muted-foreground"
                )}
              >
                <Layers className="size-4" />
                <span className="text-2xs">Pacote / Circuito</span>
              </button>
            </div>
          </div>

          {/* 2. DADOS DO PASSAGEIRO */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center gap-2 pb-1 border-b border-border/40 font-bold text-foreground uppercase tracking-wider text-2xs">
              <User className="size-3.5 text-primary" />
              <span>Passageiro Titular</span>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Nome Completo do Passageiro *</Label>
              <Input
                placeholder="Ex: Carlos Eduardo dos Santos"
                value={passengerName}
                onChange={(e) => setPassengerName(e.target.value)}
                className="h-10 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">CPF ou Passaporte</Label>
                <Input
                  placeholder="000.000.000-00"
                  value={passengerDocument}
                  onChange={(e) => setPassengerDocument(e.target.value)}
                  className="h-10 rounded-lg font-mono"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Título Personalizado (Opcional)</Label>
                <Input
                  placeholder="Ex: Voo São Paulo -> Florianópolis"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="h-10 rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">ID da Viagem Vinculada (Opcional — sincroniza com Portal do Viajante)</Label>
              <Input
                placeholder="UUID da Viagem (tourism_trips)"
                value={tripId}
                onChange={(e) => setTripId(e.target.value)}
                className="h-11 rounded-lg font-mono text-xs"
              />
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">Passageiros Adicionais ({extraPassengers.length})</Label>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setExtraPassengers((prev) => [...prev, { name: "", document: "", seat: "" }])}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1"
                >
                  <Plus className="size-3.5" />
                  <span>Passageiro</span>
                </Button>
              </div>
              {extraPassengers.map((pax, idx) => (
                <div key={`pax-${idx}`} className="grid grid-cols-1 sm:grid-cols-7 gap-2 items-center">
                  <Input
                    placeholder="Nome completo"
                    value={pax.name}
                    onChange={(e) => setExtraPassengers((prev) => prev.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))}
                    className="sm:col-span-3 h-11 rounded-lg"
                  />
                  <Input
                    placeholder="CPF / Passaporte"
                    value={pax.document || ""}
                    onChange={(e) => setExtraPassengers((prev) => prev.map((x, i) => i === idx ? { ...x, document: e.target.value } : x))}
                    className="sm:col-span-2 h-11 rounded-lg font-mono"
                  />
                  <Input
                    placeholder="Assento"
                    value={pax.seat || ""}
                    onChange={(e) => setExtraPassengers((prev) => prev.map((x, i) => i === idx ? { ...x, seat: e.target.value } : x))}
                    className="sm:col-span-1 h-11 rounded-lg font-mono"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setExtraPassengers((prev) => prev.filter((_, i) => i !== idx))}
                    className="size-11 text-destructive"
                    aria-label="Remover passageiro"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
          </div>

          {/* 3. DADOS ESPECÍFICOS: AÉREO */}
          {(voucherType === "flight" || voucherType === "package") && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center gap-2 pb-1 border-b border-border/40 font-bold text-foreground uppercase tracking-wider text-2xs">
                <Plane className="size-3.5 text-primary" />
                <span>Detalhes do Voo e Cartão de Embarque</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Cia Aérea</Label>
                  <Input
                    placeholder="Ex: LATAM Airlines"
                    value={airline}
                    onChange={(e) => setAirline(e.target.value)}
                    className="h-10 rounded-lg"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Nº do Voo</Label>
                  <Input
                    placeholder="Ex: LA 3450"
                    value={flightNumber}
                    onChange={(e) => setFlightNumber(e.target.value)}
                    className="h-10 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Origem (IATA / Cidade)</Label>
                  <Input
                    placeholder="Ex: GRU"
                    value={originAirport}
                    onChange={(e) => setOriginAirport(e.target.value.toUpperCase())}
                    className="h-10 rounded-lg font-mono"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Destino (IATA / Cidade)</Label>
                  <Input
                    placeholder="Ex: FLN"
                    value={destinationAirport}
                    onChange={(e) => setDestinationAirport(e.target.value.toUpperCase())}
                    className="h-10 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Data do Voo</Label>
                  <Input
                    type="date"
                    value={departureDate}
                    onChange={(e) => setDepartureDate(e.target.value)}
                    className="h-10 rounded-lg font-mono"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Horário de Embarque</Label>
                  <Input
                    type="time"
                    value={departureTime}
                    onChange={(e) => setDepartureTime(e.target.value)}
                    className="h-10 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Poltrona / Assento</Label>
                  <Input
                    placeholder="Ex: 14A"
                    value={seat}
                    onChange={(e) => setSeat(e.target.value.toUpperCase())}
                    className="h-10 rounded-lg font-mono"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Classe</Label>
                  <Input
                    placeholder="Econômica"
                    value={cabinClass}
                    onChange={(e) => setCabinClass(e.target.value)}
                    className="h-10 rounded-lg"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Franquia Bagagem</Label>
                  <Input
                    placeholder="10kg mão"
                    value={baggage}
                    onChange={(e) => setBaggage(e.target.value)}
                    className="h-10 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 3. DADOS ESPECÍFICOS: HOSPEDAGEM */}
          {(voucherType === "hotel" || voucherType === "package") && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center gap-2 pb-1 border-b border-border/40 font-bold text-foreground uppercase tracking-wider text-2xs">
                <Building2 className="size-3.5 text-primary" />
                <span>Detalhes da Hospedagem e Quarto</span>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Nome do Hotel ou Resort *</Label>
                <Input
                  placeholder="Ex: Ocean Palace All Inclusive Resort"
                  value={hotelName}
                  onChange={(e) => setHotelName(e.target.value)}
                  className="h-10 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Check-In</Label>
                  <Input
                    type="date"
                    value={checkInDate}
                    onChange={(e) => setCheckInDate(e.target.value)}
                    className="h-10 rounded-lg font-mono"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Check-Out</Label>
                  <Input
                    type="date"
                    value={checkOutDate}
                    onChange={(e) => setCheckOutDate(e.target.value)}
                    className="h-10 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Categoria do Quarto</Label>
                  <Input
                    placeholder="Ex: Suíte Vista Mar"
                    value={roomType}
                    onChange={(e) => setRoomType(e.target.value)}
                    className="h-10 rounded-lg"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Regime Alimentar</Label>
                  <Select value={boardBasis} onValueChange={setBoardBasis}>
                    <SelectTrigger className="h-10 rounded-lg">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="All Inclusive">All Inclusive (Tudo Incluso)</SelectItem>
                      <SelectItem value="Pensão Completa">Pensão Completa</SelectItem>
                      <SelectItem value="Meia Pensão">Meia Pensão</SelectItem>
                      <SelectItem value="Café da Manhã">Café da Manhã</SelectItem>
                      <SelectItem value="Só Hospedagem">Só Hospedagem</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Localizador / Código da Reserva</Label>
                <Input
                  placeholder="Ex: HTL-998822"
                  value={hotelConfirmation}
                  onChange={(e) => setHotelConfirmation(e.target.value)}
                  className="h-10 rounded-lg font-mono uppercase"
                />
              </div>
            </div>
          )}

          {/* 3. DADOS ESPECÍFICOS: TRANSFER */}
          {(voucherType === "transfer" || voucherType === "package") && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center gap-2 pb-1 border-b border-border/40 font-bold text-foreground uppercase tracking-wider text-2xs">
                <Car className="size-3.5 text-primary" />
                <span>Detalhes do Receptivo e Transfer</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Local de Embarque</Label>
                  <Input
                    placeholder="Ex: Aeroporto Internacional"
                    value={pickupLocation}
                    onChange={(e) => setPickupLocation(e.target.value)}
                    className="h-10 rounded-lg"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Destino do Desembarque</Label>
                  <Input
                    placeholder="Ex: Hotel / Pousada"
                    value={dropoffLocation}
                    onChange={(e) => setDropoffLocation(e.target.value)}
                    className="h-10 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Data do Transfer</Label>
                  <Input
                    type="date"
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                    className="h-11 rounded-lg"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Horário de Coleta (Pickup)</Label>
                  <Input
                    type="time"
                    value={pickupTime}
                    onChange={(e) => setPickupTime(e.target.value)}
                    className="h-11 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Tipo de Veículo</Label>
                  <Input
                    placeholder="Ex: Van Executiva"
                    value={transferVehicle}
                    onChange={(e) => setTransferVehicle(e.target.value)}
                    className="h-10 rounded-lg"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Contato do Motorista / Plantão</Label>
                  <Input
                    placeholder="(00) 00000-0000"
                    value={driverContact}
                    onChange={(e) => setDriverContact(e.target.value)}
                    className="h-10 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 3D. MULTI-HOTÉIS, MULTI-TRANSFERS, VOOS EXTRAS & ROTEIRO DIA A DIA (CIRCUITO) */}
          {(voucherType === "package" || extraFlights.length > 0 || extraHotels.length > 0 || extraTransfers.length > 0 || itineraryDays.length > 0) && (
            <div className="space-y-4 pt-2 border-t border-border/40">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setExtraFlights((prev) => [...prev, { airline: "", flightNumber: "", origin: "", destination: "", departureDate: "", departureTime: "" }])}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="size-3.5" />
                  <span>Voo Adicional</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setExtraHotels((prev) => [...prev, { hotelName: "", city: "", checkInDate: "", checkOutDate: "", roomType: "", boardBasis: "" }])}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="size-3.5" />
                  <span>Hotel Adicional</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setExtraTransfers((prev) => [...prev, { vehicleType: "Transfer Regular", pickupLocation: "", dropoffLocation: "", date: "", pickupTime: "" }])}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="size-3.5" />
                  <span>Transfer Adicional</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setToursData((prev) => [...prev, { title: "", date: "", time: "", meetingPoint: "" }])}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="size-3.5" />
                  <span>Passeio / Ingresso</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setItineraryDays((prev) => [...prev, { day_number: prev.length + 1, date: "", city: "", title: `Dia ${prev.length + 1}`, description: "", hotel_name: "" }])}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="size-3.5" />
                  <span>Dia do Roteiro</span>
                </Button>
              </div>

              {extraFlights.map((ef, idx) => (
                <div key={`ef-${idx}`} className="p-3 rounded-lg border border-border/70 bg-muted/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-foreground">Voo Adicional #{idx + 2}</span>
                    <Button type="button" variant="ghost" onClick={() => setExtraFlights((prev) => prev.filter((_, i) => i !== idx))} className="size-11 text-destructive" aria-label="Remover voo">
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <Input placeholder="Cia" value={ef.airline || ""} onChange={(e) => setExtraFlights((prev) => prev.map((x, i) => i === idx ? { ...x, airline: e.target.value } : x))} className="h-11 rounded-lg" />
                    <Input placeholder="Nº Voo" value={ef.flightNumber || ""} onChange={(e) => setExtraFlights((prev) => prev.map((x, i) => i === idx ? { ...x, flightNumber: e.target.value } : x))} className="h-11 rounded-lg" />
                    <Input placeholder="Origem" value={ef.origin || ""} onChange={(e) => setExtraFlights((prev) => prev.map((x, i) => i === idx ? { ...x, origin: e.target.value } : x))} className="h-11 rounded-lg" />
                    <Input placeholder="Destino" value={ef.destination || ""} onChange={(e) => setExtraFlights((prev) => prev.map((x, i) => i === idx ? { ...x, destination: e.target.value } : x))} className="h-11 rounded-lg" />
                    <Input type="date" value={ef.departureDate || ""} onChange={(e) => setExtraFlights((prev) => prev.map((x, i) => i === idx ? { ...x, departureDate: e.target.value } : x))} className="h-11 rounded-lg" />
                    <Input type="time" value={ef.departureTime || ""} onChange={(e) => setExtraFlights((prev) => prev.map((x, i) => i === idx ? { ...x, departureTime: e.target.value } : x))} className="h-11 rounded-lg" />
                    <Input placeholder="Localizador (PNR)" value={(ef as any).locator || ""} onChange={(e) => setExtraFlights((prev) => prev.map((x, i) => i === idx ? { ...x, locator: e.target.value } : x))} className="h-11 rounded-lg font-mono" />
                    <Input placeholder="Bagagem" value={(ef as any).baggage || ""} onChange={(e) => setExtraFlights((prev) => prev.map((x, i) => i === idx ? { ...x, baggage: e.target.value } : x))} className="h-11 rounded-lg" />
                  </div>
                </div>
              ))}

              {toursData.map((tour, idx) => (
                <div key={`tour-${idx}`} className="p-3 rounded-lg border border-border/70 bg-muted/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-foreground">Passeio / Ingresso #{idx + 1}</span>
                    <Button type="button" variant="ghost" onClick={() => setToursData((prev) => prev.filter((_, i) => i !== idx))} className="size-11 text-destructive" aria-label="Remover passeio">
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <Input placeholder="Título do Passeio" value={tour.title} onChange={(e) => setToursData((prev) => prev.map((x, i) => i === idx ? { ...x, title: e.target.value } : x))} className="sm:col-span-2 h-11 rounded-lg" />
                    <Input type="date" value={tour.date || ""} onChange={(e) => setToursData((prev) => prev.map((x, i) => i === idx ? { ...x, date: e.target.value } : x))} className="h-11 rounded-lg" />
                    <Input placeholder="Ponto de Encontro" value={tour.meetingPoint || ""} onChange={(e) => setToursData((prev) => prev.map((x, i) => i === idx ? { ...x, meetingPoint: e.target.value } : x))} className="h-11 rounded-lg" />
                  </div>
                </div>
              ))}

              {extraHotels.map((eh, idx) => (
                <div key={`eh-${idx}`} className="p-3 rounded-lg border border-border/70 bg-muted/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-foreground">Hotel Adicional #{idx + 2}</span>
                    <Button type="button" variant="ghost" onClick={() => setExtraHotels((prev) => prev.filter((_, i) => i !== idx))} className="size-11 text-destructive" aria-label="Remover hotel">
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Input placeholder="Nome do Hotel" value={eh.hotelName || eh.name || ""} onChange={(e) => setExtraHotels((prev) => prev.map((x, i) => i === idx ? { ...x, hotelName: e.target.value } : x))} className="h-11 rounded-lg" />
                    <Input placeholder="Cidade" value={eh.city || ""} onChange={(e) => setExtraHotels((prev) => prev.map((x, i) => i === idx ? { ...x, city: e.target.value } : x))} className="h-11 rounded-lg" />
                    <Input placeholder="Regime / Quarto" value={eh.boardBasis || ""} onChange={(e) => setExtraHotels((prev) => prev.map((x, i) => i === idx ? { ...x, boardBasis: e.target.value } : x))} className="h-11 rounded-lg" />
                    <Input type="date" value={eh.checkInDate || ""} onChange={(e) => setExtraHotels((prev) => prev.map((x, i) => i === idx ? { ...x, checkInDate: e.target.value, checkIn: e.target.value } : x))} className="h-11 rounded-lg" />
                    <Input type="date" value={eh.checkOutDate || ""} onChange={(e) => setExtraHotels((prev) => prev.map((x, i) => i === idx ? { ...x, checkOutDate: e.target.value, checkOut: e.target.value } : x))} className="h-11 rounded-lg" />
                    <Input placeholder="Código Reserva" value={eh.confirmationCode || ""} onChange={(e) => setExtraHotels((prev) => prev.map((x, i) => i === idx ? { ...x, confirmationCode: e.target.value } : x))} className="h-11 rounded-lg" />
                  </div>
                </div>
              ))}

              {extraTransfers.map((et, idx) => (
                <div key={`et-${idx}`} className="p-3 rounded-lg border border-border/70 bg-muted/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-foreground">Transfer Adicional #{idx + 2}</span>
                    <Button type="button" variant="ghost" onClick={() => setExtraTransfers((prev) => prev.filter((_, i) => i !== idx))} className="size-11 text-destructive" aria-label="Remover transfer">
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <Input placeholder="Origem" value={et.pickupLocation || ""} onChange={(e) => setExtraTransfers((prev) => prev.map((x, i) => i === idx ? { ...x, pickupLocation: e.target.value } : x))} className="h-11 rounded-lg" />
                    <Input placeholder="Destino" value={et.dropoffLocation || ""} onChange={(e) => setExtraTransfers((prev) => prev.map((x, i) => i === idx ? { ...x, dropoffLocation: e.target.value } : x))} className="h-11 rounded-lg" />
                    <Input type="date" value={et.date || ""} onChange={(e) => setExtraTransfers((prev) => prev.map((x, i) => i === idx ? { ...x, date: e.target.value } : x))} className="h-11 rounded-lg" />
                    <Input placeholder="Horário (ex: 14:30)" value={et.pickupTime || ""} onChange={(e) => setExtraTransfers((prev) => prev.map((x, i) => i === idx ? { ...x, pickupTime: e.target.value } : x))} className="h-11 rounded-lg" />
                  </div>
                </div>
              ))}

              {itineraryDays.map((day, idx) => (
                <div key={`day-${idx}`} className="p-3 rounded-lg border border-border/70 bg-muted/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-foreground flex items-center gap-2">
                      <Calendar className="size-3.5 text-primary" />
                      Dia {day.day_number || idx + 1}
                    </span>
                    <Button type="button" variant="ghost" onClick={() => setItineraryDays((prev) => prev.filter((_, i) => i !== idx).map((d, k) => ({ ...d, day_number: k + 1 })))} className="size-11 text-destructive" aria-label="Remover dia">
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Input placeholder="Título do dia" value={day.title || ""} onChange={(e) => setItineraryDays((prev) => prev.map((x, i) => i === idx ? { ...x, title: e.target.value } : x))} className="h-11 rounded-lg" />
                    <Input placeholder="Cidade" value={day.city || ""} onChange={(e) => setItineraryDays((prev) => prev.map((x, i) => i === idx ? { ...x, city: e.target.value } : x))} className="h-11 rounded-lg" />
                    <Input placeholder="Hotel da Pernoite" value={day.hotel_name || ""} onChange={(e) => setItineraryDays((prev) => prev.map((x, i) => i === idx ? { ...x, hotel_name: e.target.value } : x))} className="h-11 rounded-lg" />
                  </div>
                  <Textarea placeholder="Descrição das atividades, traslados e passeios do dia..." value={day.description || ""} onChange={(e) => setItineraryDays((prev) => prev.map((x, i) => i === idx ? { ...x, description: e.target.value } : x))} rows={2} className="rounded-lg resize-none text-xs" />
                </div>
              ))}
            </div>
          )}

          {/* 4. OBSERVAÇÕES & ORIENTAÇÕES */}
          <div className="space-y-2 pt-2">
            <Label className="text-xs font-semibold">Orientações de Embarque e Observações</Label>
            <Textarea
              placeholder="Instruções sobre check-in, documentos exigidos ou pontos de encontro..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              className="rounded-lg resize-none text-xs"
            />
          </div>
        </div>

        {/* FOOTER ACTIONS */}
        <div className="p-4 border-t border-border/60 bg-muted/10 flex items-center justify-end gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="rounded-lg text-xs font-bold"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => createMutation.mutate()}
            disabled={createMutation.isPending}
            className="rounded-lg text-xs font-bold gap-2 cursor-pointer shadow-xs"
          >
            {createMutation.isPending ? (
              <>
                <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                <span>{isEditing ? "Salvando..." : "Emitindo Voucher..."}</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="size-3.5" />
                <span>{isEditing ? "Salvar Alterações" : "Emitir Voucher Oficial"}</span>
              </>
            )}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
