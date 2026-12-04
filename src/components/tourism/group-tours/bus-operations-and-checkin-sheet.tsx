import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Bus, CheckCircle2, Loader2, Plus, QrCode, Users } from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState } from "@/components/state/states";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createBusLayout,
  listBusLayouts,
  listExperienceSeatReservations,
  reserveExperienceSeat,
  validateEventTicketCheckin,
} from "@/services/tourism-operations.functions";

export interface BusOperationsAndCheckinSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  experiences: Array<{ id: string; title: string }>;
}

function buildStandardSeatMatrix(totalSeats: number, floorsCount: number) {
  const cols: Array<"A" | "B" | "C" | "D"> = ["A", "B", "C", "D"];
  const matrix: Array<{ seat_number: number; floor: number; row: number; column: "A" | "B" | "C" | "D"; is_leito: boolean }> = [];
  for (let i = 0; i < totalSeats; i++) {
    const floor = floorsCount === 2 && i >= Math.floor(totalSeats * 0.75) ? 2 : 1;
    matrix.push({
      seat_number: i + 1,
      floor,
      row: Math.floor(i / 4) + 1,
      column: cols[i % 4],
      is_leito: floorsCount === 2 && floor === 2,
    });
  }
  return matrix;
}

export function BusOperationsAndCheckinSheet({
  open,
  onOpenChange,
  storeId,
  experiences,
}: BusOperationsAndCheckinSheetProps) {
  const [tab, setTab] = useState<"layouts" | "seats" | "checkin">("layouts");

  const [layoutName, setLayoutName] = useState("");
  const [busType, setBusType] = useState<"single_deck_46" | "single_deck_50" | "double_deck_leito_60" | "van_15">("single_deck_46");
  const [creatingLayout, setCreatingLayout] = useState(false);

  const [selectedExpId, setSelectedExpId] = useState(experiences[0]?.id || "");
  const [seatNumber, setSeatNumber] = useState(1);
  const [passengerName, setPassengerName] = useState("");
  const [passengerDoc, setPassengerDoc] = useState("");
  const [passengerPhone, setPassengerPhone] = useState("");
  const [reserving, setReserving] = useState(false);

  const [qrCodeHash, setQrCodeHash] = useState("");
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkinResult, setCheckinResult] = useState<{ success: boolean; message: string; attendee_name?: string; event_title?: string } | null>(null);

  const { data: layouts = [], isLoading: loadingLayouts, isError: errorLayouts, refetch: refetchLayouts } = useQuery<any[]>({
    queryKey: ["tourism-bus-layouts", storeId],
    queryFn: () => listBusLayouts(),
    enabled: open && Boolean(storeId),
  });

  const { data: reservations = [], isLoading: loadingReservations, refetch: refetchReservations } = useQuery<any[]>({
    queryKey: ["tourism-seat-reservations", selectedExpId],
    queryFn: () => listExperienceSeatReservations({ data: { experience_id: selectedExpId } }),
    enabled: open && tab === "seats" && Boolean(selectedExpId),
  });

  const handleCreateLayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || layoutName.trim().length < 2) {
      toast.error("Informe um nome válido para o layout.");
      return;
    }
    const specs = {
      single_deck_46: { total: 46, floors: 1 },
      single_deck_50: { total: 50, floors: 1 },
      double_deck_leito_60: { total: 60, floors: 2 },
      van_15: { total: 15, floors: 1 },
    }[busType];
    setCreatingLayout(true);
    try {
      await createBusLayout({
        data: {
          store_id: storeId,
          name: layoutName.trim(),
          bus_type: busType,
          total_seats: specs.total,
          floors_count: specs.floors,
          seat_matrix: buildStandardSeatMatrix(specs.total, specs.floors),
        },
      });
      setLayoutName("");
      toast.success("Layout de ônibus criado.");
      await refetchLayouts();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao criar layout.");
    } finally {
      setCreatingLayout(false);
    }
  };

  const handleReserveSeat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExpId || passengerName.trim().length < 3 || passengerDoc.trim().length < 5) {
      toast.error("Selecione a excursão e informe passageiro e documento.");
      return;
    }
    setReserving(true);
    try {
      await reserveExperienceSeat({
        data: {
          experience_id: selectedExpId,
          bus_layout_id: layouts[0]?.id,
          seat_number: Math.max(1, seatNumber),
          passenger_name: passengerName.trim(),
          passenger_doc: passengerDoc.trim(),
          passenger_phone: passengerPhone.trim() || undefined,
        },
      });
      toast.success(`Poltrona ${seatNumber} reservada para ${passengerName.trim()}.`);
      setPassengerName("");
      setPassengerDoc("");
      setPassengerPhone("");
      await refetchReservations();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao reservar poltrona.");
    } finally {
      setReserving(false);
    }
  };

  const handleValidateCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (qrCodeHash.trim().length < 6) {
      toast.error("Informe um código QR válido (mín. 6 caracteres).");
      return;
    }
    setCheckingIn(true);
    try {
      const res = await validateEventTicketCheckin({ data: { qr_code_hash: qrCodeHash.trim() } });
      setCheckinResult(res);
      if (res.success) {
        toast.success(res.message);
      } else {
        toast.warning(res.message);
      }
      setQrCodeHash("");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro ao validar check-in.";
      setCheckinResult({ success: false, message: msg });
      toast.error(msg);
    } finally {
      setCheckingIn(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-lg p-6 overflow-y-auto space-y-5">
        <SheetHeader className="space-y-1">
          <SheetTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <Bus className="size-4 text-primary" />
            <span>Poltronas, Layouts e Check-in</span>
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            Operações rodoviárias de frota, reserva de poltronas e portaria QR Code.
          </SheetDescription>
        </SheetHeader>

        <div className="flex items-center gap-2 border-b border-border/60 pb-3">
          {(
            [
              { id: "layouts", label: "Layouts", icon: Bus },
              { id: "seats", label: "Poltronas", icon: Users },
              { id: "checkin", label: "Check-in QR", icon: QrCode },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <Button
                key={item.id}
                type="button"
                variant={tab === item.id ? "secondary" : "outline"}
                onClick={() => setTab(item.id)}
                className="flex-1 h-11 min-h-11 text-xs font-semibold gap-1 rounded-lg cursor-pointer"
              >
                <Icon className="size-3.5" />
                <span>{item.label}</span>
              </Button>
            );
          })}
        </div>

        {tab === "layouts" && (
          <div className="space-y-4">
            <form onSubmit={handleCreateLayout} className="space-y-3 pb-4 border-b border-border/60">
              <Input
                value={layoutName}
                onChange={(e) => setLayoutName(e.target.value)}
                placeholder="Nome do layout (ex: G8 Double Decker 60L)"
                className="h-11 text-xs rounded-lg"
              />
              <Select value={busType} onValueChange={(v) => setBusType(v as any)}>
                <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="single_deck_46">Convencional 46 lugares</SelectItem>
                  <SelectItem value="single_deck_50">Executivo 50 lugares</SelectItem>
                  <SelectItem value="double_deck_leito_60">Double Decker Leito 60 lugares</SelectItem>
                  <SelectItem value="van_15">Van Executiva 15 lugares</SelectItem>
                </SelectContent>
              </Select>
              <Button type="submit" disabled={creatingLayout} className="w-full h-11 min-h-11 text-xs font-semibold gap-1 rounded-lg cursor-pointer">
                {creatingLayout ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Plus className="size-4" />}
                <span>Criar Layout</span>
              </Button>
              <Link
                to="/workspace/turismo/frota"
                onClick={() => onOpenChange(false)}
                className="inline-flex items-center justify-center w-full h-11 min-h-11 text-xs font-semibold rounded-lg border border-border bg-background hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Abrir Editor 2D de Frota
              </Link>
            </form>

            {loadingLayouts ? (
              <p className="text-xs text-muted-foreground text-center py-6">Carregando layouts...</p>
            ) : errorLayouts ? (
              <ErrorState title="Erro ao carregar layouts" description="Falha na consulta de frota." onRetry={() => void refetchLayouts()} />
            ) : layouts.length === 0 ? (
              <EmptyState title="Nenhum layout cadastrado" description="Crie um layout rodoviário acima." />
            ) : (
              <div className="divide-y divide-border/60 border-t border-border/60">
                {layouts.map((l: any) => (
                  <div key={l.id} className="py-3 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-foreground">{l.name}</p>
                      <p className="text-xs text-muted-foreground font-mono">
                        {l.total_seats} poltronas · {l.floors_count} piso(s)
                      </p>
                    </div>
                    <Badge variant="outline" className="text-xs">
                      {l.bus_type}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "seats" && (
          <div className="space-y-4">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Excursão / Experiência</Label>
              <Select value={selectedExpId} onValueChange={setSelectedExpId}>
                <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg">
                  <SelectValue placeholder="Selecione uma excursão..." />
                </SelectTrigger>
                <SelectContent>
                  {experiences.map((exp) => (
                    <SelectItem key={exp.id} value={exp.id}>
                      {exp.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {selectedExpId && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground">
                  Poltronas ocupadas ({reservations.length}):{" "}
                  {loadingReservations
                    ? "Carregando..."
                    : reservations.length === 0
                      ? "Nenhuma ainda"
                      : reservations.map((r: any) => `#${r.seat_number}`).join(", ")}
                </p>
              </div>
            )}

            <form onSubmit={handleReserveSeat} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input type="number" min={1} max={80} value={seatNumber} onChange={(e) => setSeatNumber(Number(e.target.value) || 1)} placeholder="Poltrona" className="h-11 text-xs font-mono rounded-lg" />
                <Input value={passengerDoc} onChange={(e) => setPassengerDoc(e.target.value)} placeholder="CPF / RG do passageiro" className="h-11 text-xs font-mono rounded-lg" />
              </div>
              <Input value={passengerName} onChange={(e) => setPassengerName(e.target.value)} placeholder="Nome completo do passageiro" className="h-11 text-xs rounded-lg" />
              <Input value={passengerPhone} onChange={(e) => setPassengerPhone(e.target.value)} placeholder="WhatsApp (opcional)" className="h-11 text-xs rounded-lg" />
              <Button type="submit" variant="secondary" disabled={reserving || !selectedExpId} className="w-full h-11 min-h-11 text-xs font-semibold rounded-lg cursor-pointer">
                {reserving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none mr-2" /> : null}
                Reservar Poltrona
              </Button>
            </form>
          </div>
        )}

        {tab === "checkin" && (
          <div className="space-y-4">
            <form onSubmit={handleValidateCheckin} className="space-y-3">
              <Input
                value={qrCodeHash}
                onChange={(e) => setQrCodeHash(e.target.value)}
                placeholder="Cole ou escaneie o hash QR Code do ingresso..."
                className="h-11 text-xs font-mono rounded-lg"
              />
              <Button type="submit" variant="secondary" disabled={checkingIn || qrCodeHash.trim().length < 6} className="w-full h-11 min-h-11 text-xs font-semibold gap-2 rounded-lg cursor-pointer">
                {checkingIn ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <CheckCircle2 className="size-4" />}
                <span>Validar Check-in</span>
              </Button>
            </form>
            {checkinResult && (
              <div className="p-4 rounded-lg border border-border bg-muted/30 space-y-1 text-xs">
                <p className="font-bold text-foreground">{checkinResult.message}</p>
                {checkinResult.attendee_name && <p className="text-muted-foreground">Passageiro: {checkinResult.attendee_name}</p>}
                {checkinResult.event_title && <p className="text-muted-foreground">Evento: {checkinResult.event_title}</p>}
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
