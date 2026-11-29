import { useState } from "react";
import { Users, Plus, Minus, Bed as BedDouble, Baby, CaretDown, Trash } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export interface GuestRoomOccupancy {
  adults: number;
  childrenAges: number[];
}

export const MAX_TRAVEL_ROOMS = 8;

export function normalizeGuestRooms(rooms?: GuestRoomOccupancy[] | null): GuestRoomOccupancy[] {
  if (!Array.isArray(rooms) || rooms.length === 0) {
    return [{ adults: 2, childrenAges: [] }];
  }
  return rooms.slice(0, MAX_TRAVEL_ROOMS).map((room) => ({
    adults: Math.max(1, Math.min(10, Math.floor(Number(room?.adults || 1)))),
    childrenAges: Array.isArray(room?.childrenAges)
      ? room.childrenAges
          .slice(0, 6)
          .map((age) => Math.max(0, Math.min(17, Math.floor(Number(age ?? 6)))))
      : [],
  }));
}

export function addTravelRoom(rooms: GuestRoomOccupancy[]): GuestRoomOccupancy[] {
  const safe = normalizeGuestRooms(rooms);
  if (safe.length >= MAX_TRAVEL_ROOMS) return safe;
  return [...safe, { adults: 2, childrenAges: [] }];
}

export function removeTravelRoom(rooms: GuestRoomOccupancy[], roomIdx: number): GuestRoomOccupancy[] {
  const safe = normalizeGuestRooms(rooms);
  if (safe.length <= 1 || roomIdx <= 0 || roomIdx >= safe.length) return safe;
  return safe.filter((_, idx) => idx !== roomIdx);
}

export function updateTravelRoomAdults(
  rooms: GuestRoomOccupancy[],
  roomIdx: number,
  delta: number,
): GuestRoomOccupancy[] {
  const safe = normalizeGuestRooms(rooms);
  return safe.map((room, idx) =>
    idx === roomIdx
      ? { ...room, adults: Math.max(1, Math.min(10, room.adults + delta)) }
      : room,
  );
}

export function updateTravelRoomChildrenCount(
  rooms: GuestRoomOccupancy[],
  roomIdx: number,
  delta: number,
): GuestRoomOccupancy[] {
  const safe = normalizeGuestRooms(rooms);
  return safe.map((room, idx) => {
    if (idx !== roomIdx) return room;
    const nextLen = Math.max(0, Math.min(6, room.childrenAges.length + delta));
    if (nextLen > room.childrenAges.length) {
      return { ...room, childrenAges: [...room.childrenAges, 6] };
    }
    return { ...room, childrenAges: room.childrenAges.slice(0, nextLen) };
  });
}

export function updateTravelRoomChildAge(
  rooms: GuestRoomOccupancy[],
  roomIdx: number,
  childIdx: number,
  age: number,
): GuestRoomOccupancy[] {
  const safe = normalizeGuestRooms(rooms);
  const clampedAge = Math.max(0, Math.min(17, Math.floor(Number(age))));
  return safe.map((room, idx) => {
    if (idx !== roomIdx) return room;
    if (childIdx < 0 || childIdx >= room.childrenAges.length) return room;
    const nextAges = [...room.childrenAges];
    nextAges[childIdx] = clampedAge;
    return { ...room, childrenAges: nextAges };
  });
}

export function countTotalTravelers(rooms: GuestRoomOccupancy[]): number {
  const safe = normalizeGuestRooms(rooms);
  return safe.reduce((sum, r) => sum + r.adults + r.childrenAges.length, 0);
}

export function isLargeTravelGroup(rooms: GuestRoomOccupancy[]): boolean {
  return countTotalTravelers(rooms) >= 10;
}

export function summarizeRoomOccupancies(rooms: GuestRoomOccupancy[]): string {
  const safe = normalizeGuestRooms(rooms);
  const adults = safe.reduce((acc, r) => acc + r.adults, 0);
  const children = safe.reduce((acc, r) => acc + r.childrenAges.length, 0);
  const roomsLabel = safe.length === 1 ? "1 quarto" : `${safe.length} quartos`;
  const adultsLabel = adults === 1 ? "1 adulto" : `${adults} adultos`;
  if (children === 0) return `${adultsLabel} · ${roomsLabel}`;
  const childrenLabel = children === 1 ? "1 criança" : `${children} crianças`;
  return `${adultsLabel}, ${childrenLabel} · ${roomsLabel}`;
}

export function formatDetailedRoomsSummary(rooms: GuestRoomOccupancy[]): string {
  const safe = normalizeGuestRooms(rooms);
  const adults = safe.reduce((acc, r) => acc + r.adults, 0);
  const allAges = safe.flatMap((r) => r.childrenAges);
  const roomsLabel = safe.length === 1 ? "1 Quarto" : `${safe.length} Quartos`;
  const adultsLabel = adults === 1 ? "1 Adulto" : `${adults} Adultos`;
  if (allAges.length === 0) {
    return `${roomsLabel} · ${adultsLabel}`;
  }
  const childrenLabel = allAges.length === 1 ? "1 Criança" : `${allAges.length} Crianças`;
  return `${roomsLabel} · ${adultsLabel} · ${childrenLabel} (${allAges.join(", ")} anos)`;
}

export interface TourismMultiRoomPickerProps {
  rooms: GuestRoomOccupancy[];
  onChange: (nextRooms: GuestRoomOccupancy[]) => void;
  mode?: "dialog" | "inline";
  className?: string;
}

export function TourismMultiRoomPicker({
  rooms,
  onChange,
  mode = "dialog",
  className,
}: TourismMultiRoomPickerProps) {
  const [open, setOpen] = useState(false);

  const safeRooms = normalizeGuestRooms(rooms);
  const detailedSummary = formatDetailedRoomsSummary(safeRooms);
  const isGroupExcursion = isLargeTravelGroup(safeRooms);

  const roomsEditorContent = (
    <div className="space-y-3">
      {/* Resumo ao vivo + Ação explícita + 1 Quarto */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 p-3">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-xs font-semibold text-foreground break-words">
            {detailedSummary}
          </p>
          {isGroupExcursion && (
            <Badge variant="secondary" className="text-xs font-semibold">
              Grupo / Excursão
            </Badge>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange(addTravelRoom(safeRooms))}
          disabled={safeRooms.length >= MAX_TRAVEL_ROOMS}
          className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="size-4" weight="bold" />
          <span>1 Quarto</span>
        </Button>
      </div>

      {/* Blocos Dinâmicos por Quarto */}
      <div className="space-y-3">
        {safeRooms.map((room, roomIdx) => (
          <div
            key={roomIdx}
            className="rounded-lg bg-muted/25 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BedDouble className="size-4 text-primary shrink-0" weight="bold" />
                <span className="text-xs font-bold text-foreground">
                  Quarto {roomIdx + 1}
                </span>
              </div>
              {roomIdx >= 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onChange(removeTravelRoom(safeRooms, roomIdx))}
                  aria-label={`Remover Quarto ${roomIdx + 1}`}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs text-muted-foreground hover:text-destructive gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash className="size-4" weight="bold" />
                  <span>Remover</span>
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Adultos */}
              <div className="space-y-1">
                <Label className="text-xs font-medium text-muted-foreground">Adultos (18+)</Label>
                <div className="flex items-center justify-between gap-2 rounded-lg bg-background px-2 py-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onChange(updateTravelRoomAdults(safeRooms, roomIdx, -1))}
                    disabled={room.adults <= 1}
                    aria-label={`Diminuir adultos no Quarto ${roomIdx + 1}`}
                    className="size-11 min-h-11 min-w-11 rounded-lg p-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Minus className="size-4" weight="bold" />
                  </Button>
                  <span className="text-sm font-bold font-mono tabular-nums text-foreground">
                    {room.adults}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onChange(updateTravelRoomAdults(safeRooms, roomIdx, 1))}
                    disabled={room.adults >= 10}
                    aria-label={`Aumentar adultos no Quarto ${roomIdx + 1}`}
                    className="size-11 min-h-11 min-w-11 rounded-lg p-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Plus className="size-4" weight="bold" />
                  </Button>
                </div>
              </div>

              {/* Crianças */}
              <div className="space-y-1">
                <Label className="text-xs font-medium text-muted-foreground">Crianças (0–17)</Label>
                <div className="flex items-center justify-between gap-2 rounded-lg bg-background px-2 py-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onChange(updateTravelRoomChildrenCount(safeRooms, roomIdx, -1))}
                    disabled={room.childrenAges.length <= 0}
                    aria-label={`Diminuir crianças no Quarto ${roomIdx + 1}`}
                    className="size-11 min-h-11 min-w-11 rounded-lg p-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Minus className="size-4" weight="bold" />
                  </Button>
                  <span className="text-sm font-bold font-mono tabular-nums text-foreground">
                    {room.childrenAges.length}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onChange(updateTravelRoomChildrenCount(safeRooms, roomIdx, 1))}
                    disabled={room.childrenAges.length >= 6}
                    aria-label={`Aumentar crianças no Quarto ${roomIdx + 1}`}
                    className="size-11 min-h-11 min-w-11 rounded-lg p-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Plus className="size-4" weight="bold" />
                  </Button>
                </div>
              </div>
            </div>

            {/* Idade exata vinculada a cada criança deste quarto */}
            {room.childrenAges.length > 0 && (
              <div className="pt-2 border-t border-border/50 space-y-2">
                <p className="text-xs font-medium text-muted-foreground flex items-center gap-2">
                  <Baby className="size-4 text-primary shrink-0" weight="bold" />
                  <span>Idade no embarque</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {room.childrenAges.map((age, cIdx) => (
                    <div key={cIdx} className="space-y-1">
                      <Label className="text-xs text-muted-foreground">
                        Quarto {roomIdx + 1} · Criança {cIdx + 1}
                      </Label>
                      <Select
                        value={String(age)}
                        onValueChange={(v) =>
                          onChange(updateTravelRoomChildAge(safeRooms, roomIdx, cIdx, Number(v)))
                        }
                      >
                        <SelectTrigger
                          aria-label={`Idade Quarto ${roomIdx + 1} Criança ${cIdx + 1}`}
                          className="h-11 min-h-11 rounded-lg text-xs"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Array.from({ length: 18 }, (_, y) => (
                            <SelectItem key={y} value={String(y)}>
                              {y === 0 ? "0 anos (Colo)" : `${y} ${y === 1 ? "ano" : "anos"}`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );

  if (mode === "inline") {
    return <div className={cn("w-full", className)}>{roomsEditorContent}</div>;
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => setOpen(true)}
        className={cn(
          "w-full h-11 min-h-11 px-3 rounded-lg bg-background justify-between gap-2 text-xs sm:text-sm font-medium text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          <Users className="size-4 text-primary shrink-0" weight="bold" />
          <span className="truncate">{detailedSummary}</span>
          {isGroupExcursion && (
            <Badge variant="secondary" className="text-xs font-semibold shrink-0">
              Grupo / Excursão
            </Badge>
          )}
        </span>
        <CaretDown className="size-4 text-muted-foreground shrink-0" weight="bold" />
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md rounded-2xl max-h-dvh overflow-y-auto pt-safe-modal">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <BedDouble className="size-5 text-primary" weight="bold" />
              <span>Quartos e Viajantes</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Defina os quartos, adultos e a idade exata de cada criança.
            </DialogDescription>
          </DialogHeader>

          <div className="py-1">{roomsEditorContent}</div>

          <Button
            type="button"
            onClick={() => setOpen(false)}
            className="w-full h-11 min-h-11 rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Confirmar Viajantes
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
