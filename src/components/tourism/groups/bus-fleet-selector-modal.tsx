import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bus, Search, Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { listVehicleLayouts } from '@/services/vehicle-layouts.functions';
import type { BusSeatDTO } from '@/services/group-tours.functions';
import type { VehicleLayoutSnapshot } from '@/lib/tourism/bus-seat-engine';

interface BusFleetSelectorModalProps {
  isOpen?: boolean;
  open?: boolean;
  onClose?: () => void;
  onOpenChange?: (open: boolean) => void;
  currentSeats?: BusSeatDTO[];
  onSelectVehicle: (data: {
    busCompanyName: string;
    busPlate: string;
    driverName: string;
    driverPhone: string;
    newSeats: BusSeatDTO[];
    vehicleLayoutId?: string;
    vehicleLayoutName?: string;
    layoutSnapshot?: VehicleLayoutSnapshot;
  }) => void;
}

export function buildBusSeatsFromLayout(
  selected: {
    seat_map?: Array<{
      type?: string;
      r?: number;
      c?: number;
      label?: string;
      deck?: number;
      status?: string;
      seat_number?: number;
      row?: number;
      column?: string;
      floor?: number;
    }>;
    total_capacity?: number;
  },
  currentSeats: BusSeatDTO[] = [],
): BusSeatDTO[] {
  const passengerMap = new Map<number, { name?: string | null; doc?: string | null; phone?: string | null; point?: string | null }>();
  currentSeats.forEach((s) => {
    if (s.passenger_name) {
      passengerMap.set(s.seat_number, {
        name: s.passenger_name,
        doc: s.passenger_document,
        phone: s.passenger_phone,
        point: s.boarding_point,
      });
    }
  });

  const newSeats: BusSeatDTO[] = [];
  const cols: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];
  const rawSeatMap = Array.isArray(selected.seat_map) ? selected.seat_map : [];
  const mappedSeats = rawSeatMap
    .filter((c) => c.type === 'seat')
    .sort((a, b) => {
      const numA = Number(String(a.label || a.seat_number || "").replace(/\D+/g, "")) || 0;
      const numB = Number(String(b.label || b.seat_number || "").replace(/\D+/g, "")) || 0;
      if (numA !== numB) return numA - numB;
      return (Number(a.deck || 1) - Number(b.deck || 1)) || (Number(a.r || 0) - Number(b.r || 0)) || (Number(a.c || 0) - Number(b.c || 0));
    });

  if (mappedSeats.length > 0) {
    mappedSeats.forEach((cell, idx) => {
      const parsedFromLabel = Number(String(cell.label || "").replace(/\D+/g, ""));
      const seatNum = Number.isFinite(parsedFromLabel) && parsedFromLabel > 0
        ? parsedFromLabel
        : Number(cell.seat_number || idx + 1);
      const pass = passengerMap.get(seatNum);
      const colIdx = typeof cell.c === "number"
        ? (cell.c >= 3 ? cell.c - 1 : cell.c)
        : (idx % 4);
      const resolvedCol = (cell.column && cols.includes(cell.column as 'A' | 'B' | 'C' | 'D')
        ? cell.column
        : cols[Math.max(0, Math.min(3, colIdx))]) as 'A' | 'B' | 'C' | 'D';
      const resolvedFloor = (Number(cell.deck ?? cell.floor ?? 1) === 2 ? 2 : 1) as 1 | 2;
      const resolvedRow = typeof cell.r === "number" ? cell.r + 1 : Number(cell.row || Math.floor(idx / 4) + 1);

      newSeats.push({
        seat_number: seatNum,
        row: resolvedRow,
        column: resolvedCol,
        floor: resolvedFloor,
        status: cell.status === 'blocked' ? 'blocked' : pass?.name ? 'reserved' : 'free',
        passenger_name: pass?.name || null,
        passenger_document: pass?.doc || null,
        passenger_phone: pass?.phone || null,
        boarding_point: pass?.point || null,
      });
    });
  } else {
    const cap = Number(selected.total_capacity || 44);
    let seatNum = 1;
    const totalRows = Math.ceil(cap / 4);
    for (let r = 1; r <= totalRows; r++) {
      for (const c of cols) {
        if (seatNum > cap) break;
        const pass = passengerMap.get(seatNum);
        newSeats.push({
          seat_number: seatNum,
          row: r,
          column: c,
          floor: 1,
          status: pass?.name ? 'reserved' : 'free',
          passenger_name: pass?.name || null,
          passenger_document: pass?.doc || null,
          passenger_phone: pass?.phone || null,
          boarding_point: pass?.point || null,
        });
        seatNum++;
      }
    }
  }

  return newSeats;
}

export function BusFleetSelectorModal({
  isOpen,
  open,
  onClose,
  onOpenChange,
  currentSeats = [],
  onSelectVehicle,
}: BusFleetSelectorModalProps) {
  const modalOpen = Boolean(isOpen ?? open);
  const handleClose = () => {
    onClose?.();
    onOpenChange?.(false);
  };

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');

  const { data: layouts = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['vehicle-layouts-selector'],
    queryFn: () => listVehicleLayouts({ data: {} }),
    enabled: modalOpen,
  });

  const filteredVehicles = layouts.filter(
    (v: any) =>
      (v.name || '').toLowerCase().includes(search.toLowerCase()) ||
      (v.vehicle_type || '').toLowerCase().includes(search.toLowerCase())
  );

  const effectiveSelectedId = selectedId || filteredVehicles[0]?.id || '';

  const handleConfirm = () => {
    const selected = layouts.find((v: any) => v.id === effectiveSelectedId);
    if (!selected) return;

    const newSeats = buildBusSeatsFromLayout(selected as any, currentSeats);
    const rawSeatMap = Array.isArray((selected as any).seat_map) ? (selected as any).seat_map : [];
    const layoutSnapshot: VehicleLayoutSnapshot | undefined =
      rawSeatMap.length > 0
        ? {
            layout_id: selected.id,
            name: selected.name,
            vehicle_type: (selected as any).vehicle_type || 'bus',
            supplier_name: (selected as any).supplier_name || null,
            coach_theme: (selected as any).coach_theme || 'modern_light',
            amenities_summary: Array.isArray((selected as any).amenities_summary) ? (selected as any).amenities_summary : [],
            coach_photos: Array.isArray((selected as any).coach_photos) ? (selected as any).coach_photos : [],
            rows: Number((selected as any).rows || 12),
            cols: Number((selected as any).cols || 5),
            is_double_decker: Boolean((selected as any).is_double_decker),
            deck1_label: (selected as any).deck1_label || 'Piso Inferior',
            deck2_label: (selected as any).deck2_label || 'Piso Superior',
            seat_map: rawSeatMap,
          }
        : undefined;

    onSelectVehicle({
      busCompanyName: selected.name || 'Frota da Agência',
      busPlate: (selected as any).plate || '',
      driverName: (selected as any).driver_name || '',
      driverPhone: (selected as any).driver_phone || '',
      newSeats,
      vehicleLayoutId: selected.id,
      vehicleLayoutName: selected.name,
      layoutSnapshot,
    });
    handleClose();
  };

  return (
    <Dialog open={modalOpen} onOpenChange={(nextOpen) => !nextOpen && handleClose()}>
      <DialogContent className="sm:max-w-xl p-0 overflow-hidden rounded-lg bg-card border border-border shadow-overlay">
        <DialogHeader className="p-5 border-b border-border/70 bg-muted/20">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              <Bus className="size-4" />
            </div>
            <div>
              <DialogTitle className="text-sm font-bold text-foreground">
                Vincular Veículo da Frota 2D
              </DialogTitle>
              <p className="text-2xs text-muted-foreground">
                Importa capacidade e mapa 2D real cadastrado na frota da agência
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="p-5 space-y-4 max-h-vh-70 overflow-y-auto no-scrollbar">
          <div className="relative">
            <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar modelo cadastrado na frota..."
              className="h-11 pl-9 rounded-lg text-xs bg-muted/20"
            />
          </div>

          {isLoading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              <span>Carregando veículos da frota...</span>
            </div>
          ) : isError ? (
            <div className="py-8 text-center space-y-2 border border-destructive/30 bg-destructive/5 rounded-lg p-4">
              <p className="text-xs font-bold text-destructive">Erro ao carregar veículos da frota</p>
              <Button type="button" variant="outline" onClick={() => refetch()} className="h-11 text-xs">
                Tentar Novamente
              </Button>
            </div>
          ) : filteredVehicles.length === 0 ? (
            <div className="py-8 text-center space-y-2 border border-dashed border-border rounded-lg p-4">
              <Bus className="size-8 mx-auto text-muted-foreground/50" />
              <p className="text-xs font-bold text-foreground">Nenhum veículo cadastrado na Frota 2D</p>
              <p className="text-2xs text-muted-foreground">
                Cadastre um modelo de ônibus ou van em Turismo &gt; Frota 2D para vincular aqui.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredVehicles.map((v: any) => (
                <div
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.currentTarget.click();
                    }
                  }}
                  key={v.id}
                  onClick={() => setSelectedId(v.id)}
                  className={
                    'p-4 rounded-lg border transition-colors duration-200 cursor-pointer space-y-2 ' +
                    (effectiveSelectedId === v.id
                      ? 'border-primary bg-primary/5 shadow-overlay ring-1 ring-primary'
                      : 'border-border bg-card hover:border-border/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')
                  }
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-foreground">{v.name}</span>
                        {v.is_double_decker && (
                          <Badge className="bg-primary/20 text-primary hover:bg-primary/20 text-2xs py-0 h-4">
                            Double Decker (2 Andares)
                          </Badge>
                        )}
                      </div>
                      <p className="text-2xs text-muted-foreground uppercase font-mono">
                        {v.vehicle_type || 'bus'}
                      </p>
                    </div>
                    <Badge variant="outline" className="font-mono text-2xs">
                      {v.total_capacity || 0} lugares
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <DialogFooter className="p-4 border-t border-border/70 bg-muted/10 flex items-center justify-between sm:justify-between">
          <Button type="button" variant="ghost" onClick={handleClose} className="h-11 rounded-lg text-xs">
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={handleConfirm}
            disabled={!effectiveSelectedId}
            className="h-11 rounded-lg bg-primary text-primary-foreground font-bold text-xs shadow-overlay px-5"
          >
            Vincular Veículo Selecionado
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
