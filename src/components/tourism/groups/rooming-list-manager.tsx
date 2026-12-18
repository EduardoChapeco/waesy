import React, { useMemo, useState } from "react";
import type { BusSeatDTO, HotelRoomAllocationDTO } from "@/services/group-tours.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, Trash, BedDouble, User, Building, Download, Copy, FileSpreadsheet, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { exportElementAsPdf } from "@/lib/pdf-export";

interface RoomingListManagerProps {
  rooms: HotelRoomAllocationDTO[];
  onRoomsChange: (updatedRooms: HotelRoomAllocationDTO[]) => void;
  tourTitle?: string;
  seats?: BusSeatDTO[];
}

export function RoomingListManager({ rooms, onRoomsChange, tourTitle, seats = [] }: RoomingListManagerProps) {
  const [isAddRoomOpen, setIsAddRoomOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [hotelName, setHotelName] = useState("");
  const [roomNumber, setRoomNumber] = useState("");
  const [roomType, setRoomType] = useState<"single" | "double_couple" | "double_twin" | "triple" | "quadruple">("double_couple");

  const [passengersList, setPassengersList] = useState<Array<{ name: string; document?: string }>>([
    { name: "", document: "" },
    { name: "", document: "" },
  ]);

  const unallocatedBusPassengers = useMemo(() => {
    const allocatedNames = new Set(
      rooms.flatMap((r) => r.passengers.map((p) => p.name.trim().toLowerCase())),
    );
    return seats
      .filter((s) => s.status === "reserved" && s.passenger_name?.trim())
      .filter((s) => !allocatedNames.has(s.passenger_name!.trim().toLowerCase()))
      .sort((a, b) => a.seat_number - b.seat_number);
  }, [seats, rooms]);

  const handleAssignBusPassenger = (seat: BusSeatDTO) => {
    setPassengersList((prev) => {
      const next = [...prev];
      const emptyIdx = next.findIndex((p) => !p.name.trim());
      if (emptyIdx >= 0) {
        next[emptyIdx] = {
          name: seat.passenger_name || "",
          document: seat.passenger_document || "",
        };
      } else {
        toast.info("Todas as vagas deste quarto já estão preenchidas.");
      }
      return next;
    });
  };

 const capacityMap = {
 single: 1,
 double_couple: 2,
 double_twin: 2,
 triple: 3,
 quadruple: 4,
 };

 const handleRoomTypeChange = (type: any) => {
 setRoomType(type);
 const targetCap = capacityMap[type as keyof typeof capacityMap];
 setPassengersList((prev) => {
 const next = [...prev];
 while (next.length < targetCap) next.push({ name: "", document: "" });
 return next.slice(0, targetCap);
 });
 };

 const handleAddRoom = () => {
 if (!hotelName.trim()) return;

 const newRoom: HotelRoomAllocationDTO = {
 room_id: "rm_" + Math.random().toString(36).substring(2, 7),
 hotel_name: hotelName.trim(),
 room_number: roomNumber.trim() || null,
 room_type: roomType,
 capacity: capacityMap[roomType],
 passengers: passengersList.filter((p) => p.name.trim()),
 };

 onRoomsChange([...rooms, newRoom]);
 setIsAddRoomOpen(false);
 setHotelName("");
 setRoomNumber("");
 setPassengersList([{ name: "", document: "" }]);
 };

 const handleRemoveRoom = (roomId: string) => {
 onRoomsChange(rooms.filter((r) => r.room_id !== roomId));
 };

 const totalPaxInRooms = rooms.reduce((acc, r) => acc + r.passengers.length, 0);

 const handleExportCSV = () => {
 if (rooms.length === 0) {
 toast.error("Nenhum quarto cadastrado na lista de quartos.");
 return;
 }

 const headers = ["Hotel", "Numero_Quarto", "Tipo_Acomodacao", "Capacidade", "Hospede_Nome", "Documento"];
 const rows: string[] = [];

 rooms.forEach((r) => {
 if (r.passengers.length === 0) {
 rows.push([
 `"${r.hotel_name}"`,
 `"${r.room_number || "A Definir"}"`,
 `"${r.room_type}"`,
 r.capacity,
 `"Vazio"`,
 `""`,
 ].join(";"));
 } else {
 r.passengers.forEach((p) => {
 rows.push([
 `"${r.hotel_name}"`,
 `"${r.room_number || "A Definir"}"`,
 `"${r.room_type}"`,
 r.capacity,
 `"${p.name}"`,
 `"${p.document || ""}"`,
 ].join(";"));
 });
 }
 });

 const csvContent = "\uFEFF" + [headers.join(";"), ...rows].join("\n");
 const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
 const url = URL.createObjectURL(blob);
 const link = document.createElement("a");
 link.setAttribute("href", url);
 link.setAttribute("download", `rooming-list-${(tourTitle || "excursao").toLowerCase().replace(/\s+/g, "-")}.csv`);
 document.body.appendChild(link);
 link.click();
 document.body.removeChild(link);
 toast.success("Lista de quartos exportada com sucesso (CSV / Excel).");
 };

 const handleCopyReceptionSummary = () => {
 if (rooms.length === 0) {
 toast.error("Nenhum quarto para copiar.");
 return;
 }

 let summary = ` ROOMING LIST OFICIAL — ${tourTitle || "Excursão Waesy"}\n`;
 summary += `Total de Quartos: ${rooms.length} | Total de Hóspedes: ${totalPaxInRooms}\n\n`;

 rooms.forEach((r, idx) => {
 summary += `Quarto ${idx + 1}: ${r.room_number ? `Nº ${r.room_number}` : "A Definir"} [${r.room_type.toUpperCase()}] — Hotel: ${r.hotel_name}\n`;
 if (r.passengers.length === 0) {
 summary += `   (Sem hóspedes alocados)\n`;
 } else {
 r.passengers.forEach((p) => {
 summary += `   • ${p.name}${p.document ? ` (Doc: ${p.document})` : ""}\n`;
 });
 }
 summary += `\n`;
 });

 navigator.clipboard.writeText(summary);
 toast.success("Resumo da lista de quartos copiado para a área de transferência!");
 };

 const handleExportPDF = async () => {
 if (rooms.length === 0) return;
 try {
 setIsExportingPdf(true);
 await exportElementAsPdf(
 "rooming-list-print-table",
 `Rooming_List_${(tourTitle || "Hotel").replace(/\s+/g, "_")}.pdf`
 );
 toast.success("Lista de quartos exportada em PDF com sucesso!");
 } catch (err: any) {
 toast.error(err?.message || "Erro ao exportar PDF.");
 } finally {
 setIsExportingPdf(false);
 }
 };

  return (
    <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
      {/* Header do Rooming List */}
      <div className="p-4 sm:p-6 border-b border-border/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Building className="size-4 text-primary shrink-0" />
            <h2 className="text-sm font-semibold text-foreground">
              Lista de Quartos da Hospedagem
            </h2>
            <Badge variant="outline" className="text-xs font-mono tabular-nums rounded-full">
              {rooms.length} {rooms.length === 1 ? "quarto" : "quartos"} · {totalPaxInRooms} hóspedes
            </Badge>
            {unallocatedBusPassengers.length > 0 && (
              <Badge
                variant="outline"
                className="text-xs rounded-full bg-warning/15 text-warning-strong border-warning/30 tabular-nums"
              >
                {unallocatedBusPassengers.length} sem quarto
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Distribuição de passageiros por apartamento para envio à recepção do hotel.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {rooms.length > 0 && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={handleCopyReceptionSummary}
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Copy className="size-4 text-muted-foreground" />
                <span>Copiar Recepção</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleExportCSV}
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <FileSpreadsheet className="size-4 text-primary" />
                <span>Exportar CSV</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={isExportingPdf}
                onClick={handleExportPDF}
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Download className="size-4 text-primary" />
                <span>{isExportingPdf ? "Gerando..." : "Exportar PDF"}</span>
              </Button>
            </>
          )}

          <Dialog open={isAddRoomOpen} onOpenChange={setIsAddRoomOpen}>
            <DialogTrigger asChild>
              <Button className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Plus className="size-4" />
                <span>Adicionar Quarto</span>
              </Button>
            </DialogTrigger>

            <DialogContent className="sm:max-w-lg rounded-2xl p-6 bg-card border-border">
              <DialogHeader className="space-y-1">
                <DialogTitle className="text-base font-semibold text-foreground">
                  Novo Quarto no Hotel
                </DialogTitle>
              </DialogHeader>

              <div className="space-y-4 pt-2 text-xs">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Nome do Hotel / Pousada *</Label>
                  <Input
                    placeholder="Ex: Hotel Plaza Centro"
                    value={hotelName}
                    onChange={(e) => setHotelName(e.target.value)}
                    className="h-11 text-xs rounded-xl"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Tipo de Acomodação</Label>
                    <select
                      value={roomType}
                      onChange={(e) => handleRoomTypeChange(e.target.value)}
                      className="w-full h-11 rounded-xl bg-background border border-border px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="single">Single (1 Pessoa)</option>
                      <option value="double_couple">Duplo Casal (2 Pessoas)</option>
                      <option value="double_twin">Duplo Twin / 2 Camas (2 Pessoas)</option>
                      <option value="triple">Triplo (3 Pessoas)</option>
                      <option value="quadruple">Quádruplo (4 Pessoas)</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Nº do Quarto (Opcional)</Label>
                    <Input
                      placeholder="Ex: 204"
                      value={roomNumber}
                      onChange={(e) => setRoomNumber(e.target.value)}
                      className="h-11 text-xs rounded-xl"
                    />
                  </div>
                </div>

                {unallocatedBusPassengers.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-border/50">
                    <Label className="text-xs font-semibold flex items-center gap-2 text-muted-foreground">
                      <UserPlus className="size-3.5 text-primary" />
                      <span>Preencher com passageiros sem quarto ({unallocatedBusPassengers.length})</span>
                    </Label>
                    <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto">
                      {unallocatedBusPassengers.slice(0, 12).map((seat) => (
                        <Button
                          key={seat.seat_number}
                          type="button"
                          variant="outline"
                          onClick={() => handleAssignBusPassenger(seat)}
                          className="h-11 min-h-11 px-3 rounded-xl text-xs font-medium gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className="font-mono text-primary">#{seat.seat_number}</span>
                          <span>{seat.passenger_name}</span>
                        </Button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2 pt-2 border-t border-border/50">
                  <Label className="text-xs font-semibold">Hóspedes deste Quarto ({capacityMap[roomType]} vagas)</Label>
                  {passengersList.map((p, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <Input
                        placeholder={`Hóspede ${idx + 1}`}
                        value={p.name}
                        onChange={(e) => {
                          const updated = [...passengersList];
                          updated[idx].name = e.target.value;
                          setPassengersList(updated);
                        }}
                        className="h-11 text-xs rounded-xl"
                      />
                      <Input
                        placeholder="Documento (RG/CPF)"
                        value={p.document || ""}
                        onChange={(e) => {
                          const updated = [...passengersList];
                          updated[idx].document = e.target.value;
                          setPassengersList(updated);
                        }}
                        className="h-11 text-xs rounded-xl font-mono"
                      />
                    </div>
                  ))}
                </div>

                <Button
                  type="button"
                  onClick={handleAddRoom}
                  className="w-full h-11 min-h-11 rounded-xl text-xs font-semibold mt-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Salvar Quarto na Lista
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Lista de Quartos Alocados (Plana, zero Containeritis) */}
      {rooms.length === 0 ? (
        <div className="py-16 px-6 text-center space-y-2 text-xs text-muted-foreground">
          <BedDouble className="size-10 mx-auto opacity-40" />
          <p className="text-sm font-semibold text-foreground">Nenhum quarto configurado ainda</p>
          <p className="max-w-sm mx-auto">
            Adicione os apartamentos do hotel e vincule os passageiros do ônibus com um clique.
          </p>
        </div>
      ) : (
        <div id="rooming-list-print-table" className="divide-y divide-border/60 bg-card">
          {rooms.map((r) => (
            <div
              key={r.room_id}
              className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-muted/20 transition-colors"
            >
              <div className="space-y-2 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <BedDouble className="size-4 text-primary shrink-0" />
                  <span className="text-sm font-semibold text-foreground break-words">
                    {r.hotel_name}
                  </span>
                  {r.room_number && (
                    <Badge variant="outline" className="font-mono text-xs rounded-full">
                      Quarto {r.room_number}
                    </Badge>
                  )}
                  <Badge variant="secondary" className="text-xs rounded-full">
                    {r.room_type === "single"
                      ? "Single"
                      : r.room_type === "double_couple"
                        ? "Casal"
                        : r.room_type === "double_twin"
                          ? "Twin"
                          : r.room_type === "triple"
                            ? "Triplo"
                            : "Quádruplo"}
                  </Badge>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {r.passengers.length}/{r.capacity} hóspedes
                  </span>
                </div>

                {r.passengers.length > 0 ? (
                  <div className="flex flex-wrap gap-3 text-xs text-foreground">
                    {r.passengers.map((p, i) => (
                      <span key={i} className="inline-flex items-center gap-2 font-medium break-words">
                        <User className="size-3.5 text-muted-foreground shrink-0" />
                        <span>{p.name}</span>
                        {p.document && (
                          <span className="font-mono text-muted-foreground">({p.document})</span>
                        )}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">Sem hóspedes atribuídos</p>
                )}
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => handleRemoveRoom(r.room_id)}
                aria-label={`Remover quarto ${r.room_number || r.hotel_name}`}
                className="size-11 min-h-11 min-w-11 rounded-xl text-muted-foreground hover:text-destructive shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring self-end sm:self-center"
              >
                <Trash className="size-4" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
