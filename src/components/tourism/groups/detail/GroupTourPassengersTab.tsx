import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Bus,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  Search,
  Users,
} from "lucide-react";
import { WhatsappLogo } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIsoDatePtBr } from "@/lib/travel/trip-dates";
import type { BusSeatDTO, GroupTourDTO } from "@/services/group-tours.functions";

interface GroupTourPassengersTabProps {
  tour: GroupTourDTO;
  isExportingManifest: boolean;
  onExportManifest: () => void;
  onExportCsv: () => void;
  onOpenSeatMap: () => void;
}

type PassengerFilter = "all" | "missing_doc" | "missing_phone" | "missing_boarding";

export function GroupTourPassengersTab({
  tour,
  isExportingManifest,
  onExportManifest,
  onExportCsv,
  onOpenSeatMap,
}: GroupTourPassengersTabProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<PassengerFilter>("all");

  const reservedSeats = useMemo(
    () =>
      (tour.seats || [])
        .filter((s) => s.status === "reserved")
        .sort((a, b) => a.seat_number - b.seat_number),
    [tour.seats],
  );

  const counts = useMemo(() => {
    const missingDoc = reservedSeats.filter(
      (s) => !s.passenger_document || !s.passenger_document.trim(),
    ).length;
    const missingPhone = reservedSeats.filter(
      (s) => !s.passenger_phone || !s.passenger_phone.trim(),
    ).length;
    const missingBoarding = reservedSeats.filter(
      (s) => !s.boarding_point || !s.boarding_point.trim(),
    ).length;
    return {
      all: reservedSeats.length,
      missingDoc,
      missingPhone,
      missingBoarding,
    };
  }, [reservedSeats]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reservedSeats.filter((s) => {
      if (filter === "missing_doc" && s.passenger_document?.trim()) return false;
      if (filter === "missing_phone" && s.passenger_phone?.trim()) return false;
      if (filter === "missing_boarding" && s.boarding_point?.trim()) return false;
      if (!q) return true;
      return (
        String(s.seat_number).includes(q) ||
        (s.passenger_name || "").toLowerCase().includes(q) ||
        (s.passenger_document || "").toLowerCase().includes(q) ||
        (s.passenger_phone || "").toLowerCase().includes(q) ||
        (s.boarding_point || "").toLowerCase().includes(q)
      );
    });
  }, [reservedSeats, search, filter]);

  const handleCopyDoc = (doc: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(doc);
      toast.success("Documento copiado.");
    }
  };

  const handleOpenWhatsApp = (seat: BusSeatDTO) => {
    const digits = (seat.passenger_phone || "").replace(/\D/g, "");
    if (!digits) {
      toast.error("Passageiro sem telefone cadastrado.");
      return;
    }
    const phone = digits.startsWith("55") ? digits : `55${digits}`;
    const msg = encodeURIComponent(
      `Olá ${seat.passenger_name || "Viajante"}! Confirmamos sua poltrona #${seat.seat_number} na excursão "${tour.title}" (${tour.destination}), com saída em ${formatIsoDatePtBr(tour.departure_date)} às ${tour.departure_time}. Local de embarque: ${seat.boarding_point || tour.departure_city}.`,
    );
    window.open(`https://wa.me/${phone}?text=${msg}`, "_blank", "noopener,noreferrer");
  };

  const filterChips: Array<{ id: PassengerFilter; label: string; count: number }> = [
    { id: "all", label: "Todos", count: counts.all },
    { id: "missing_doc", label: "Sem Documento", count: counts.missingDoc },
    { id: "missing_phone", label: "Sem Telefone", count: counts.missingPhone },
    { id: "missing_boarding", label: "Sem Embarque", count: counts.missingBoarding },
  ];

  return (
    <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
      {/* Cabeçalho da Lista */}
      <div className="p-4 sm:p-6 border-b border-border/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <Users className="size-4 text-primary shrink-0" />
            <h2 className="text-sm font-semibold text-foreground">
              Passageiros e Manifesto ANTT
            </h2>
          </div>
          <p className="text-xs text-muted-foreground">
            {reservedSeats.length} passageiro(s) alocado(s) · {counts.missingDoc} pendência(s) de
            documento para embarque rodoviário.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onExportCsv}
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <FileSpreadsheet className="size-4 text-primary" />
            <span>Exportar CSV</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isExportingManifest}
            onClick={onExportManifest}
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Download className="size-4 text-primary" />
            <span>{isExportingManifest ? "Gerando..." : "Manifesto ANTT (PDF)"}</span>
          </Button>
          <Button
            type="button"
            onClick={onOpenSeatMap}
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Bus className="size-4" />
            <span>Alocar no Mapa</span>
          </Button>
        </div>
      </div>

      {/* Barra de Busca e Filtros */}
      <div className="px-4 sm:px-6 py-3 border-b border-border/60 bg-muted/20 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative w-full md:max-w-sm">
          <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, RG/CPF, poltrona ou embarque..."
            className="h-11 pl-9 rounded-xl text-xs bg-card"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {filterChips.map((chip) => {
            const active = filter === chip.id;
            return (
              <Button
                key={chip.id}
                type="button"
                variant={active ? "default" : "outline"}
                onClick={() => setFilter(chip.id)}
                className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>{chip.label}</span>
                <span className="font-mono tabular-nums opacity-80">{chip.count}</span>
              </Button>
            );
          })}
        </div>
      </div>

      {/* Conteúdo */}
      {reservedSeats.length === 0 ? (
        <div className="py-16 px-6 text-center space-y-3">
          <Users className="size-10 mx-auto text-muted-foreground/40" />
          <h3 className="text-sm font-semibold text-foreground">
            Nenhum passageiro alocado ainda
          </h3>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            Abra o Mapa do Ônibus para reservar poltronas e registrar nome, RG/CPF, telefone e
            ponto de embarque.
          </p>
          <Button
            type="button"
            onClick={onOpenSeatMap}
            className="h-11 min-h-11 px-5 rounded-xl text-xs font-semibold gap-2 mt-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Bus className="size-4" />
            <span>Abrir Mapa do Ônibus</span>
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-12 px-6 text-center space-y-2">
          <p className="text-sm font-semibold text-foreground">
            Nenhum passageiro corresponde ao filtro selecionado
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setSearch("");
              setFilter("all");
            }}
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Limpar Filtros
          </Button>
        </div>
      ) : (
        <>
          {/* Mobile List */}
          <ul className="divide-y divide-border/60 md:hidden">
            {filtered.map((seat) => {
              const hasDoc = Boolean(seat.passenger_document?.trim());
              return (
                <li key={seat.seat_number} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="outline" className="font-mono text-xs tabular-nums">
                          #{seat.seat_number}
                        </Badge>
                        <span className="text-sm font-semibold text-foreground break-words">
                          {seat.passenger_name || "Passageiro sem nome"}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground font-mono">
                        {hasDoc ? seat.passenger_document : "Documento pendente"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Embarque: {seat.boarding_point || tour.departure_city}
                      </p>
                    </div>
                    {hasDoc ? (
                      <CheckCircle2 className="size-4 text-success shrink-0 mt-1" />
                    ) : (
                      <AlertTriangle className="size-4 text-warning-strong shrink-0 mt-1" />
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {seat.passenger_phone && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleOpenWhatsApp(seat)}
                        className="h-11 min-h-11 flex-1 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <WhatsappLogo size={15} weight="fill" />
                        <span>WhatsApp</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={onOpenSeatMap}
                      className="h-11 min-h-11 flex-1 rounded-xl text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Editar no Mapa
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Desktop Table */}
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-24">Poltrona</TableHead>
                  <TableHead>Passageiro</TableHead>
                  <TableHead>Documento (RG/CPF)</TableHead>
                  <TableHead>Telefone</TableHead>
                  <TableHead>Embarque</TableHead>
                  <TableHead>Prontidão</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((seat) => {
                  const hasDoc = Boolean(seat.passenger_document?.trim());
                  return (
                    <TableRow key={seat.seat_number}>
                      <TableCell className="font-mono font-semibold tabular-nums">
                        #{seat.seat_number}
                        {seat.floor === 2 && (
                          <span className="text-muted-foreground font-normal ml-1">P2</span>
                        )}
                      </TableCell>
                      <TableCell className="font-semibold text-foreground break-words">
                        {seat.passenger_name || "Passageiro sem nome"}
                      </TableCell>
                      <TableCell>
                        {hasDoc ? (
                          <button
                            type="button"
                            onClick={() => handleCopyDoc(seat.passenger_document!)}
                            className="inline-flex items-center gap-2 font-mono text-xs text-foreground hover:text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1 py-1"
                          >
                            <span>{seat.passenger_document}</span>
                            <Copy className="size-3 text-muted-foreground" />
                          </button>
                        ) : (
                          <span className="text-xs text-warning-strong font-medium">
                            Pendente
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                        {seat.passenger_phone || "—"}
                      </TableCell>
                      <TableCell className="text-xs text-foreground">
                        {seat.boarding_point || tour.departure_city}
                      </TableCell>
                      <TableCell>
                        {hasDoc ? (
                          <Badge
                            variant="outline"
                            className="text-xs bg-success/15 text-success border-success/30"
                          >
                            OK ANTT
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="text-xs bg-warning/15 text-warning-strong border-warning/30"
                          >
                            Sem Doc
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          {seat.passenger_phone && (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() => handleOpenWhatsApp(seat)}
                              aria-label={`Enviar WhatsApp para ${seat.passenger_name || "passageiro"}`}
                              className="size-11 min-h-11 min-w-11 rounded-xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <WhatsappLogo size={16} weight="fill" className="text-success" />
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={onOpenSeatMap}
                            className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            Mapa
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </section>
  );
}
