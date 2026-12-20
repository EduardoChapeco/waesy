import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Plane, Hotel, Calendar, Users, MapPin, DollarSign, CheckCircle2, FileText, Loader2, Phone, User, ShieldCheck, Upload, Plus } from "lucide-react";
import { toast } from "sonner";
import { createManualTrip } from "@/services/travel-lifecycle.functions";
import { processOperatorQuoteOcr } from "@/services/travel-operator-ocr.functions";
import { formatUserFacingOcrError } from "@/lib/ai/ocr-payload-sanitizer";
import { reconcileVoucherParties } from "@/lib/travel/voucher-parties-reconciler";
import { deriveTripDatesAndCities } from "@/lib/travel/trip-dates";

export interface NewTripSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
  storeId?: string;
}

export function NewTripSheet({
  open,
  onOpenChange,
  onSuccess,
  storeId,
}: NewTripSheetProps) {
  const [title, setTitle] = useState("");
  const [destinationCity, setDestinationCity] = useState("");
  const [travelStartDate, setTravelStartDate] = useState("");
  const [travelEndDate, setTravelEndDate] = useState("");
  const [adultsCount, setAdultsCount] = useState(2);
  const [childrenCount, setChildrenCount] = useState(0);
  const [totalBrl, setTotalBrl] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientWhatsapp, setClientWhatsapp] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientDocument, setClientDocument] = useState("");
  const [status, setStatus] = useState<"confirmed" | "in_progress" | "completed">("confirmed");
  const [hotelName, setHotelName] = useState("");
  const [airlineName, setAirlineName] = useState("");
  const [flightLocator, setFlightLocator] = useState("");
  const [operatorName, setOperatorName] = useState("");
  const [saleDate, setSaleDate] = useState("");
  const [generateContract, setGenerateContract] = useState(true);
  const [notes, setNotes] = useState("");
  const [isImportingDoc, setIsImportingDoc] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pastedText, setPastedText] = useState("");
  const [keepOpenForNext, setKeepOpenForNext] = useState(false);
  const [extractedOcrPayload, setExtractedOcrPayload] = useState<any | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const resetForm = () => {
    setTitle("");
    setDestinationCity("");
    setTravelStartDate("");
    setTravelEndDate("");
    setAdultsCount(2);
    setChildrenCount(0);
    setTotalBrl("");
    setClientName("");
    setClientWhatsapp("");
    setClientEmail("");
    setClientDocument("");
    setStatus("confirmed");
    setHotelName("");
    setAirlineName("");
    setFlightLocator("");
    setOperatorName("");
    setSaleDate("");
    setNotes("");
    setPastedText("");
    setExtractedOcrPayload(null);
  };

  const applyExtractedTripData = (q: any) => {
    setExtractedOcrPayload(q);
    const derived = deriveTripDatesAndCities({
      travelStart: q.travel_start,
      travelEnd: q.travel_end,
      origin: q.origin,
      destination: q.destination,
      flights: q.flights,
      hotels: q.hotels,
    });
    const dest = derived.destination || "";
    if (dest) {
      setDestinationCity(dest);
      setTitle((prev) => prev || `Viagem ${dest}`);
    }
    if (derived.departureDate) setTravelStartDate(derived.departureDate);
    if (derived.returnDate) setTravelEndDate(derived.returnDate);
    if (typeof q.adults_count === "number" && q.adults_count > 0) setAdultsCount(q.adults_count);
    if (typeof q.children_count === "number") setChildrenCount(q.children_count);
    if (q.gross_price_cents && q.gross_price_cents > 0) {
      setTotalBrl((q.gross_price_cents / 100).toFixed(2).replace(".", ","));
    }
    if (q.client_name) setClientName(q.client_name);
    if (q.client_phone) setClientWhatsapp(q.client_phone);
    if (q.client_email) setClientEmail(q.client_email);
    if (q.client_document) setClientDocument(q.client_document);
    if (q.operator_name) setOperatorName(q.operator_name);
    if (q.hotels?.[0]?.hotel_name) setHotelName(q.hotels[0].hotel_name);
    if (q.flights?.[0]?.airline || q.flights?.[0]?.airline_name) {
      setAirlineName(q.flights[0].airline || q.flights[0].airline_name);
    }
    const locator = q.flights?.[0]?.locator || q.quote_reference_number || "";
    if (locator) setFlightLocator(String(locator));
    const notesParts = [q.notes, q.cancellation_rules].filter(Boolean);
    if (notesParts.length > 0) setNotes((prev) => prev || notesParts.join("\n\n"));
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []).slice(0, 12);
    if (selectedFiles.length === 0) return;
    setIsImportingDoc(true);
    const toastId = toast.loading(
      selectedFiles.length === 1
        ? `Extraindo dados de ${selectedFiles[0].name}...`
        : `Consolidando ${selectedFiles.length} documentos...`,
    );
    try {
      const batchFiles = await Promise.all(
        selectedFiles.map(
          (file) =>
            new Promise<{ fileBase64: string; fileMime: string; fileName: string }>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () =>
                resolve({
                  fileBase64: String(reader.result || "").split(",")[1] || "",
                  fileMime:
                    file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg"),
                  fileName: file.name,
                });
              reader.onerror = () => reject(new Error(`Falha ao ler ${file.name}.`));
              reader.readAsDataURL(file);
            }),
        ),
      );
      const res = await processOperatorQuoteOcr({
        data: {
          files: batchFiles,
          ...(batchFiles.length === 1 ? batchFiles[0] : {}),
          storeId,
        },
      });
      if (res?.data) {
        applyExtractedTripData(res.data);
        toast.success(
          selectedFiles.length > 1
            ? `${selectedFiles.length} documentos consolidados! Confira e salve.`
            : "Dados da venda extraídos! Confira e salve.",
          { id: toastId },
        );
      } else {
        toast.error("Não foi possível extrair dados deste(s) arquivo(s).", { id: toastId });
      }
    } catch (err: any) {
      toast.error(formatUserFacingOcrError(err, "Erro ao ler documento."), { id: toastId });
    } finally {
      setIsImportingDoc(false);
      e.target.value = "";
    }
  };

  const handleImportText = async () => {
    if (!pastedText.trim()) return;
    setIsImportingDoc(true);
    const toastId = toast.loading("Extraindo dados do texto...");
    try {
      const res = await processOperatorQuoteOcr({
        data: { rawText: pastedText.trim(), storeId },
      });
      if (res?.data) {
        applyExtractedTripData(res.data);
        setShowPasteBox(false);
        setPastedText("");
        toast.success("Dados extraídos! Confira e salve.", { id: toastId });
      } else {
        toast.error("Não foi possível extrair dados do texto.", { id: toastId });
      }
    } catch (err: any) {
      toast.error(formatUserFacingOcrError(err, "Erro ao analisar texto."), { id: toastId });
    } finally {
      setIsImportingDoc(false);
    }
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error("Título da viagem é obrigatório.");
      if (!destinationCity.trim()) throw new Error("Destino é obrigatório.");
      if (!clientName.trim()) throw new Error("Nome do passageiro/cliente é obrigatório.");

      // Parse BRL currency to integer cents (supports "12.450,80" and "12450.80")
      const normalizedMoney = totalBrl.includes(",")
        ? totalBrl.replace(/\./g, "").replace(",", ".").replace(/[^\d.-]/g, "")
        : totalBrl.replace(/[^\d.-]/g, "");
      const cleanedNum = parseFloat(normalizedMoney) || 0;
      const totalCents = Math.round(cleanedNum * 100);

      const ocr = extractedOcrPayload;
      const ocrPassengers = Array.isArray(ocr?.passengers)
        ? ocr.passengers.map((p: any) => ({
            name: String(p?.name || p?.full_name || "").trim(),
            document: p?.document || p?.cpf || null,
            birth_date: p?.birth_date || null,
            email: p?.email || null,
            phone: p?.phone || null,
          }))
        : [];
      const ocrContractors = Array.isArray(ocr?.contractors)
        ? ocr.contractors.map((c: any) => ({
            name: String(c?.name || "").trim(),
            cpf: c?.cpf || null,
            rg: c?.rg || null,
            birth_date: c?.birth_date || null,
            phone: c?.phone || null,
            email: c?.email || null,
            address: c?.address || null,
          }))
        : [];
      const { reconciled: reconciledManual } = reconcileVoucherParties({
        client_name: clientName.trim(),
        client_whatsapp: clientWhatsapp.trim() || null,
        client_email: clientEmail.trim() || null,
        client_document: clientDocument.trim() || null,
        contractors: ocrContractors,
        passengers: ocrPassengers,
      });

      const tariffRules = ocr ? {
        cancellation_penalty: ocr.cancellation_rules || null,
        hotel_policies: ocr.hotel_policies || null,
        air_policies: ocr.air_policies || null,
        transfer_tour_policies: ocr.transfer_tour_policies || null,
        car_rental_policies: ocr.car_rental_policies || null,
        general_operator_policies: ocr.general_policies || null,
        minor_travel_policy: ocr.minor_travel_policy || null,
        local_hotel_fees: ocr.local_hotel_fees || null,
        online_checkin_url: ocr.online_checkin_url || null,
        booking_emission_deadline: ocr.booking_emission_deadline || null,
        agency_penalty_pct: typeof ocr.agency_penalty_pct === "number" ? ocr.agency_penalty_pct : null,
        penalty_tiers: Array.isArray(ocr.penalty_tiers) ? ocr.penalty_tiers : null,
        faq_items: Array.isArray(ocr.faq_items) ? ocr.faq_items : null,
      } : null;

      return createManualTrip({
        data: {
          storeId,
          title: title.trim(),
          destinationCity: destinationCity.trim(),
          travelStartDate: travelStartDate || null,
          travelEndDate: travelEndDate || null,
          adultsCount: Number(adultsCount) || 1,
          childrenCount: Number(childrenCount) || 0,
          totalCents,
          clientName: clientName.trim(),
          clientWhatsapp: clientWhatsapp.trim() || null,
          clientEmail: clientEmail.trim() || null,
          clientDocument: clientDocument.trim() || null,
          status,
          notes: notes.trim() || null,
          hotelName: hotelName.trim() || null,
          airlineName: airlineName.trim() || null,
          flightLocator: flightLocator.trim() || null,
          operatorName: operatorName.trim() || null,
          saleDate: saleDate || null,
          generateContract,
          tariffRules,
          flights: Array.isArray(ocr?.flights) ? ocr.flights : null,
          hotels: Array.isArray(ocr?.hotels) ? ocr.hotels : null,
          transfers: Array.isArray(ocr?.transfers) ? ocr.transfers : null,
          tours: (() => {
            const rawTours = Array.isArray(ocr?.tours) ? ocr.tours : [];
            const rawTickets = Array.isArray(ocr?.tickets)
              ? ocr.tickets.map((tk: any) => ({
                  title: tk.attraction_name || tk.title || "Ingresso",
                  date: tk.date || null,
                  location: tk.location || null,
                  included: tk.included ?? true,
                  notes: tk.notes || tk.ticket_type || null,
                }))
              : [];
            const combined = [...rawTours, ...rawTickets];
            return combined.length > 0 ? combined : null;
          })(),
          insurance:
            Array.isArray(ocr?.insurances) && ocr.insurances.length > 0
              ? {
                  provider: ocr.insurances[0].provider || ocr.insurances[0].plan_name || null,
                  policy_number: ocr.insurances[0].policy_number || null,
                  coverage_details: ocr.insurances[0].coverage_medical || ocr.insurances[0].notes || null,
                }
              : null,
          itinerary: Array.isArray(ocr?.itinerary_days) ? ocr.itinerary_days : null,
          inclusions: Array.isArray(ocr?.inclusions) ? ocr.inclusions : null,
          exclusions: Array.isArray(ocr?.exclusions) ? ocr.exclusions : null,
          contractors:
            Array.isArray(reconciledManual.contractors) && reconciledManual.contractors.length > 0
              ? reconciledManual.contractors.map((c) => ({
                  name: c.name,
                  cpf: c.cpf || null,
                  rg: c.rg || null,
                  birth_date: c.birth_date || null,
                  phone: c.phone || null,
                  email: c.email || null,
                  address: c.address || null,
                }))
              : null,
          passengers:
            Array.isArray(reconciledManual.passengers) && reconciledManual.passengers.length > 0
              ? reconciledManual.passengers.map((p) => ({
                  name: p.name,
                  document: p.document || p.cpf || null,
                  birth_date: p.birth_date || null,
                  email: p.email || null,
                  phone: p.phone || null,
                }))
              : null,
          financialDetails: ocr ? {
            total_amount_cents: totalCents || ocr.gross_price_cents || 0,
            fare_cents: ocr.products_subtotal_cents || null,
            taxes_cents: ocr.taxes_cents || null,
            installments_count: ocr.max_installments || null,
          } : null,
        },
      });
    },
    onSuccess: (res) => {
      toast.success(
        res.contractId
          ? `Viagem ${res.tripNumber} e contrato gerados!`
          : `Viagem ${res.tripNumber} cadastrada com sucesso!`,
      );
      resetForm();
      onSuccess?.();
      if (!keepOpenForNext) {
        onOpenChange(false);
      }
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao salvar viagem.");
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
              Operações de Turismo
            </Badge>
          </div>
          <SheetTitle className="text-lg font-black tracking-tight text-foreground flex items-center gap-2">
            <Plane className="size-5 text-primary" />
            <span>Registrar Nova Viagem / Reserva</span>
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            Cadastre uma viagem confirmada no sistema para emitir vouchers, rooming list e gerenciar PNRs.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
          {/* 1. DADOS DA VIAGEM */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-1 border-b border-border/40 font-bold text-foreground uppercase tracking-wider text-xs">
              <MapPin className="size-3.5 text-primary" />
              <span>Dados do Roteiro e Destino</span>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Título do Roteiro *</Label>
              <Input
                placeholder="Ex: Férias Porto Seguro - Família Silva"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="h-10 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Cidade Destino *</Label>
                <Input
                  placeholder="Ex: Porto Seguro, BA"
                  value={destinationCity}
                  onChange={(e) => setDestinationCity(e.target.value)}
                  className="h-10 rounded-lg"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Status Inicial</Label>
                <Select value={status} onValueChange={(v: any) => setStatus(v)}>
                  <SelectTrigger className="h-10 rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="confirmed">Confirmada</SelectItem>
                    <SelectItem value="in_progress">Em Andamento</SelectItem>
                    <SelectItem value="completed">Concluída</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Data de Partida / Embarque</Label>
                <Input
                  type="date"
                  value={travelStartDate}
                  onChange={(e) => setTravelStartDate(e.target.value)}
                  className="h-10 rounded-lg font-mono"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Data de Retorno</Label>
                <Input
                  type="date"
                  value={travelEndDate}
                  onChange={(e) => setTravelEndDate(e.target.value)}
                  className="h-10 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Adultos</Label>
                <Input
                  type="number"
                  min="1"
                  value={adultsCount}
                  onChange={(e) => setAdultsCount(parseInt(e.target.value) || 1)}
                  className="h-10 rounded-lg font-mono"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Crianças</Label>
                <Input
                  type="number"
                  min="0"
                  value={childrenCount}
                  onChange={(e) => setChildrenCount(parseInt(e.target.value) || 0)}
                  className="h-10 rounded-lg font-mono"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Valor Total (R$)</Label>
                <Input
                  placeholder="Ex: 5.400,00"
                  value={totalBrl}
                  onChange={(e) => setTotalBrl(e.target.value)}
                  className="h-10 rounded-lg font-mono font-bold"
                />
              </div>
            </div>
          </div>

          {/* 2. DADOS DO CLIENTE / PASSAGEIRO PRINCIPAL */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-1 border-b border-border/40 font-bold text-foreground uppercase tracking-wider text-xs">
              <User className="size-3.5 text-primary" />
              <span>Passageiro Principal / Contratante</span>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Nome Completo *</Label>
              <Input
                placeholder="Ex: Carlos Eduardo dos Santos"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="h-10 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">WhatsApp / Telefone</Label>
                <Input
                  placeholder="(49) 99999-9999"
                  value={clientWhatsapp}
                  onChange={(e) => setClientWhatsapp(e.target.value)}
                  className="h-10 rounded-lg"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">E-mail</Label>
                <Input
                  type="email"
                  placeholder="carlos@email.com"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  className="h-10 rounded-lg"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">CPF / Passaporte</Label>
                <Input
                  placeholder="000.000.000-00"
                  value={clientDocument}
                  onChange={(e) => setClientDocument(e.target.value)}
                  className="h-10 rounded-lg font-mono"
                />
              </div>
            </div>
          </div>

          {/* 3. LOGÍSTICA & FORNECEDORES (VOOS & HOSPEDAGEM) */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-1 border-b border-border/40 font-bold text-foreground uppercase tracking-wider text-xs">
              <Hotel className="size-3.5 text-primary" />
              <span>Hospedagem e Localizadores de Voo</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Hotel / Resort Reservado</Label>
                <Input
                  placeholder="Ex: Porto Seguro Eco Bahia Hotel"
                  value={hotelName}
                  onChange={(e) => setHotelName(e.target.value)}
                  className="h-10 rounded-lg"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Companhia Aérea</Label>
                <Input
                  placeholder="Ex: LATAM Airlines"
                  value={airlineName}
                  onChange={(e) => setAirlineName(e.target.value)}
                  className="h-10 rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Código Localizador do Voo (PNR)</Label>
              <Input
                placeholder="Ex: JJ9021 / ABC123"
                value={flightLocator}
                onChange={(e) => setFlightLocator(e.target.value)}
                className="h-10 rounded-lg font-mono uppercase"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Operadora / Fornecedor</Label>
                <Input
                  placeholder="Ex: Orinter, FRT, CVC, Azul..."
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  className="h-10 rounded-lg"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Data da Venda (Competência)</Label>
                <Input
                  type="date"
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                  className="h-10 rounded-lg"
                />
              </div>
            </div>

            <div className="p-3 rounded-lg border border-border/60 bg-muted/20 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">Preenchimento Rápido por Documento</span>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="application/pdf,image/*"
                    onChange={handleImportFile}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isImportingDoc}
                    onClick={() => fileInputRef.current?.click()}
                    className="h-11 sm:h-9 text-xs gap-1"
                  >
                    {isImportingDoc ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" /> : <Upload className="size-3.5" />}
                    <span>Importar PDF / Imagem</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isImportingDoc}
                    onClick={() => setShowPasteBox((v) => !v)}
                    className="h-11 sm:h-9 text-xs gap-1"
                  >
                    <FileText className="size-3.5" />
                    <span>Colar Texto</span>
                  </Button>
                </div>
              </div>
              {showPasteBox && (
                <div className="space-y-2 pt-2">
                  <Textarea
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder="Cole aqui o resumo da reserva / confirmação da operadora..."
                    rows={3}
                    className="text-xs rounded-lg bg-background"
                  />
                  <div className="flex justify-end">
                    <Button type="button" size="sm" onClick={handleImportText} disabled={isImportingDoc || !pastedText.trim()} className="h-11 sm:h-9 text-xs font-semibold">
                      Extrair Dados
                    </Button>
                  </div>
                </div>
              )}
              {extractedOcrPayload && (
                <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex flex-wrap items-center gap-2 text-xs">
                  <ShieldCheck className="size-3.5 text-emerald-600 shrink-0" />
                  <span className="font-semibold text-foreground">Políticas e itens prontos para salvar:</span>
                  {extractedOcrPayload.hotel_policies && <Badge variant="secondary" className="text-2xs">Hotel</Badge>}
                  {extractedOcrPayload.air_policies && <Badge variant="secondary" className="text-2xs">Aéreo</Badge>}
                  {extractedOcrPayload.transfer_tour_policies && <Badge variant="secondary" className="text-2xs">Receptivo</Badge>}
                  {extractedOcrPayload.car_rental_policies && <Badge variant="secondary" className="text-2xs">Locação</Badge>}
                  {Array.isArray(extractedOcrPayload.penalty_tiers) && extractedOcrPayload.penalty_tiers.length > 0 && (
                    <Badge variant="outline" className="text-2xs font-mono">
                      {extractedOcrPayload.penalty_tiers.length} prazo(s) de multa
                    </Badge>
                  )}
                </div>
              )}
            </div>

            <label className="inline-flex items-center gap-2 h-11 min-h-11 px-3 rounded-lg border border-border/60 bg-card cursor-pointer text-xs font-semibold text-foreground">
              <input
                type="checkbox"
                checked={generateContract}
                onChange={(e) => setGenerateContract(e.target.checked)}
                className="size-4"
              />
              <FileText className="size-4 text-primary shrink-0" />
              <span>Gerar contrato automaticamente para assinatura do cliente</span>
            </label>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Observações Internas</Label>
              <Textarea
                placeholder="Detalhes sobre transfers, preferências de assento ou solicitações especiais..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                className="rounded-lg resize-none text-xs"
              />
            </div>
          </div>
        </div>

        {/* FOOTER ACTIONS */}
        <div className="p-4 border-t border-border/60 bg-muted/10 flex flex-wrap items-center justify-end gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="h-11 min-h-11 rounded-lg text-xs font-bold"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setKeepOpenForNext(true);
              createMutation.mutate();
            }}
            disabled={createMutation.isPending}
            className="h-11 min-h-11 rounded-lg text-xs font-bold gap-1 cursor-pointer"
          >
            <Plus className="size-3.5" />
            <span>Salvar & Lançar Próxima</span>
          </Button>
          <Button
            type="button"
            onClick={() => {
              setKeepOpenForNext(false);
              createMutation.mutate();
            }}
            disabled={createMutation.isPending}
            className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer shadow-xs"
          >
            {createMutation.isPending ? (
              <>
                <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                <span>Registrando...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="size-3.5" />
                <span>Salvar Reserva de Viagem</span>
              </>
            )}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
