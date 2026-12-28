import React, { useEffect, useMemo, useState } from "react";
import {
  Box,
  Bus,
  Check,
  Clock,
  Coffee,
  Compass,
  DoorOpen,
  Layers,
  Lock,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Ticket,
  User,
  Users,
  Utensils,
} from "lucide-react";
import { projectIsometric3D } from "@/lib/spatial/spatial-core";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useWindowSizeClass } from "@/hooks/use-mobile";
import { formatMoney } from "@/lib/money";
import type { SeatCell } from "@/services/vehicle-layouts.functions";
import {
  formatHoldCountdown,
  resolveSeatFeeCents,
  SEAT_CATEGORY_LABELS,
  STRUCTURAL_ELEMENT_LABELS,
  type SeatPricingPolicy,
  type SeatReservationRecord,
  type SeatViewerRole,
  type VehicleLayoutSnapshot,
} from "@/lib/tourism/bus-seat-engine";

export interface BusSeatMap2DProps {
  layout: VehicleLayoutSnapshot;
  reservations: SeatReservationRecord[];
  mode: "workspace" | "checkout" | "readonly";
  viewerRole?: SeatViewerRole;
  pricingPolicy?: Partial<SeatPricingPolicy> | null;
  selectedSeatNumbers?: number[];
  highlightedSeatNumbers?: number[];
  maxSelectable?: number;
  activeHoldExpiresAt?: string | null;
  sidebar?: React.ReactNode;
  sidebarPosition?: "left" | "right";
  hideSummaryHeader?: boolean;
  onToggleSeat?: (seatNumber: number, cell: SeatCell, feeCents: number) => void;
  onInspectSeat?: (
    seatNumber: number,
    cell: SeatCell,
    reservation: SeatReservationRecord | null,
    feeCents: number,
  ) => void;
}

function parseSeatNumber(label: string, fallback: number): number {
  const digits = String(label || "").replace(/\D+/g, "");
  const n = Number(digits);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function StructuralCell({ cell }: { cell: SeatCell }) {
  if (cell.type === "aisle") {
    return (
      <div
        aria-hidden="true"
        className="h-14 w-full rounded-sm bg-muted/25"
      />
    );
  }

  if (cell.type === "empty" || cell.type === "seat") {
    return <div aria-hidden="true" className="h-14" />;
  }

  const label = cell.label || STRUCTURAL_ELEMENT_LABELS[cell.type] || cell.type;

  const iconMap: Record<string, React.ReactNode> = {
    driver: <Compass className="size-3.5 text-primary shrink-0" />,
    guide: <User className="size-3.5 text-primary shrink-0" />,
    door: <DoorOpen className="size-3.5 text-success shrink-0" />,
    wc: <ShieldCheck className="size-3.5 text-warning-strong shrink-0" />,
    stairs: <Layers className="size-3.5 text-muted-foreground shrink-0" />,
    frigobar: <Snowflake className="size-3.5 text-primary shrink-0" />,
    geladeira: <Snowflake className="size-3.5 text-primary shrink-0" />,
    cafeteira: <Coffee className="size-3.5 text-warning-strong shrink-0" />,
    kitchen: <Utensils className="size-3.5 text-warning-strong shrink-0" />,
    vip_room: <Sparkles className="size-3.5 text-primary shrink-0" />,
    hall: <DoorOpen className="size-3.5 text-muted-foreground shrink-0" />,
  };

  return (
    <div
      className={cn(
        "h-14 rounded-lg bg-muted/50 px-2 flex flex-col items-center justify-center text-center gap-1",
        cell.type === "vip_room" && "bg-primary/10",
        cell.type === "wc" && "bg-warning/10",
        (cell.type === "frigobar" || cell.type === "geladeira") && "bg-primary/10",
        (cell.type === "cafeteira" || cell.type === "kitchen") && "bg-warning/10",
      )}
      aria-label={label}
    >
      {iconMap[cell.type]}
      <span className="text-2xs font-bold uppercase tracking-tight text-foreground leading-none break-words">
        {label}
      </span>
    </div>
  );
}

export function BusSeatMap2D({
  layout,
  reservations,
  mode,
  viewerRole = "public",
  pricingPolicy,
  selectedSeatNumbers = [],
  highlightedSeatNumbers = [],
  maxSelectable,
  activeHoldExpiresAt,
  sidebar,
  sidebarPosition = "left",
  hideSummaryHeader = false,
  onToggleSeat,
  onInspectSeat,
}: BusSeatMap2DProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const { isCompact } = useWindowSizeClass();
  const [mobileView, setMobileView] = useState<"list" | "map">("list");
  const [perspective, setPerspective] = useState<"2d" | "3d">("2d");

  // Atualiza cronômetros de hold de 15min a cada segundo quando há holds ativos
  const hasActiveHolds = useMemo(() => {
    if (activeHoldExpiresAt) return true;
    return reservations.some((r) => r.status === "held" && Boolean(r.hold_expires_at));
  }, [activeHoldExpiresAt, reservations]);

  useEffect(() => {
    if (!hasActiveHolds) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveHolds]);

  const decks = useMemo(() => {
    const found = Array.from(new Set(layout.seat_map.map((c) => Number(c.deck || 1)))).sort(
      (a, b) => b - a,
    );
    return found.length > 0 ? found : [1];
  }, [layout.seat_map]);

  const initialDeck = useMemo(() => {
    if (highlightedSeatNumbers.length > 0) {
      const targetNum = highlightedSeatNumbers[0];
      const match = layout.seat_map.find(
        (c) => c.type === "seat" && parseSeatNumber(c.label, -1) === targetNum,
      );
      if (match?.deck) return Number(match.deck);
    }
    return decks[0] || 1;
  }, [decks, highlightedSeatNumbers, layout.seat_map]);

  const [activeDeck, setActiveDeck] = useState<number>(initialDeck);

  useEffect(() => {
    if (highlightedSeatNumbers.length > 0) {
      const targetNum = highlightedSeatNumbers[0];
      const match = layout.seat_map.find(
        (c) => c.type === "seat" && parseSeatNumber(c.label, -1) === targetNum,
      );
      if (match?.deck && Number(match.deck) !== activeDeck) {
        setActiveDeck(Number(match.deck));
        return;
      }
    }
    if (!decks.includes(activeDeck)) {
      setActiveDeck(decks[0] || 1);
    }
  }, [decks, activeDeck, highlightedSeatNumbers, layout.seat_map]);

  const reservationBySeat = useMemo(() => {
    const map = new Map<number, SeatReservationRecord>();
    for (const r of reservations) {
      if (r.status === "cancelled" || r.status === "expired") continue;
      if (r.status === "held" && r.hold_expires_at) {
        const exp = new Date(r.hold_expires_at).getTime();
        if (Number.isFinite(exp) && exp <= nowMs) continue;
      }
      map.set(r.seat_number, r);
    }
    return map;
  }, [reservations, nowMs]);

  const allSeatCells = useMemo(
    () => layout.seat_map.filter((c) => c.type === "seat"),
    [layout.seat_map],
  );

  const stats = useMemo(() => {
    let free = 0;
    let held = 0;
    let confirmed = 0;
    let blocked = 0;
    allSeatCells.forEach((cell, idx) => {
      const num = parseSeatNumber(cell.label, idx + 1);
      const res = reservationBySeat.get(num);
      if (cell.status === "blocked") {
        blocked++;
      } else if (res?.status === "confirmed" || res?.status === "boarded") {
        confirmed++;
      } else if (res?.status === "held") {
        held++;
      } else {
        free++;
      }
    });
    return { total: allSeatCells.length, free, held, confirmed, blocked };
  }, [allSeatCells, reservationBySeat]);

  const deckCells = useMemo(
    () => layout.seat_map.filter((c) => Number(c.deck || 1) === activeDeck),
    [layout.seat_map, activeDeck],
  );

  const deckRowsCount = useMemo(() => {
    const maxR = deckCells.reduce((acc, c) => Math.max(acc, c.r), 0);
    return Math.max(1, maxR + 1);
  }, [deckCells]);

  const deckColsCount = useMemo(() => {
    const maxC = deckCells.reduce((acc, c) => Math.max(acc, c.c), 0);
    return Math.max(layout.cols || 4, maxC + 1);
  }, [deckCells, layout.cols]);

  const cellGridMap = useMemo(() => {
    const map = new Map<string, SeatCell>();
    for (const cell of deckCells) {
      map.set(`${cell.r}:${cell.c}`, cell);
    }
    return map;
  }, [deckCells]);

  const aisleColumnIndices = useMemo(() => {
    const set = new Set<number>();
    for (let c = 0; c < deckColsCount; c++) {
      const colCells = deckCells.filter((cell) => cell.c === c);
      const hasSeat = colCells.some((cell) => cell.type === "seat");
      const hasAisle = colCells.some((cell) => cell.type === "aisle");
      if (!hasSeat && hasAisle) {
        set.add(c);
      }
    }
    return set;
  }, [deckCells, deckColsCount]);

  const gridTemplateColumns = useMemo(() => {
    return Array.from({ length: deckColsCount })
      .map((_, c) => (aisleColumnIndices.has(c) ? "24px" : "minmax(0, 1fr)"))
      .join(" ");
  }, [deckColsCount, aisleColumnIndices]);

  const activeHoldTimer = formatHoldCountdown(activeHoldExpiresAt, nowMs);
  const isPaidSelection =
    pricingPolicy?.seat_selection_mode === "paid" ||
    pricingPolicy?.seat_selection_mode === "paid_by_category";

  const coachTheme = layout.coach_theme || "modern_light";

  const deckTabsNode = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      {decks.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Pisos do ônibus">
          {decks.map((deckNum) => {
            const label =
              deckNum === 2
                ? layout.deck2_label || "Piso Superior"
                : layout.deck1_label || "Piso Inferior";
            const deckSeatCells = allSeatCells.filter((c) => Number(c.deck || 1) === deckNum);
            const deckFree = deckSeatCells.filter((c, i) => {
              const num = parseSeatNumber(c.label, i + 1);
              return c.status !== "blocked" && !reservationBySeat.has(num);
            }).length;

            return (
              <Button
                key={deckNum}
                type="button"
                role="tab"
                aria-selected={activeDeck === deckNum}
                variant={activeDeck === deckNum ? "default" : "outline"}
                onClick={() => setActiveDeck(deckNum)}
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold gap-2 focus-visible:ring-2"
              >
                <Layers className="size-4" />
                <span>{label}</span>
                <Badge
                  variant={activeDeck === deckNum ? "secondary" : "outline"}
                  className="text-2xs font-mono"
                >
                  {deckFree}/{deckSeatCells.length}
                </Badge>
              </Button>
            );
          })}
        </div>
      ) : (
        <div />
      )}

      <div
        role="group"
        aria-label="Perspectiva do mapa de poltronas"
        className="flex items-center gap-1 p-1 rounded-xl bg-muted/50"
      >
        <Button
          type="button"
          variant={perspective === "2d" ? "default" : "ghost"}
          aria-pressed={perspective === "2d"}
          onClick={() => setPerspective("2d")}
          className="h-11 min-h-11 px-3 rounded-lg text-xs font-mono font-bold focus-visible:ring-2"
        >
          2D
        </Button>
        <Button
          type="button"
          variant={perspective === "3d" ? "default" : "ghost"}
          aria-pressed={perspective === "3d"}
          onClick={() => setPerspective("3d")}
          className="h-11 min-h-11 px-3 rounded-lg text-xs font-mono font-bold gap-1 focus-visible:ring-2"
        >
          <Box className="size-3.5" />
          <span>3D</span>
        </Button>
      </div>
    </div>
  );

  // Vista 3D explodida de múltiplos pisos (reutiliza a mesma matriz e regras RBAC/hold do 2D)
  const deck3DScene = useMemo(() => {
    if (perspective !== "3d") return null;
    const width = 520;
    const height = decks.length > 1 ? 420 : 300;
    const maxR = layout.seat_map.reduce((acc, c) => Math.max(acc, c.r), 0) + 1;
    const maxC = Math.max(layout.cols || 4, layout.seat_map.reduce((acc, c) => Math.max(acc, c.c), 0) + 1);
    const params = {
      yawDeg: 32,
      pitchDeg: 34,
      scale: Math.max(20, Math.min(34, 240 / Math.max(maxR, maxC))),
      originX: width / 2,
      originY: height / 2 + (decks.length > 1 ? 40 : 12),
    };
    const sortedDecks = [...decks].sort((a, b) => a - b);
    const deckSpacingZ = decks.length > 1 ? 3.8 : 0;

    const project = (wx: number, wy: number, wz: number) =>
      projectIsometric3D(
        { x: wx - maxC / 2, y: wy - maxR / 2, z: wz - (sortedDecks.length - 1) * deckSpacingZ * 0.5 },
        params,
      );

    const layers = sortedDecks.map((deckNum, dIdx) => {
      const z = dIdx * deckSpacingZ;
      const floorPts = [
        project(-0.2, -0.2, z),
        project(maxC + 0.2, -0.2, z),
        project(maxC + 0.2, maxR + 0.2, z),
        project(-0.2, maxR + 0.2, z),
      ]
        .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(" ");
      const headerPos = project(maxC / 2, -0.4, z + 0.35);

      const cells = layout.seat_map
        .filter((c) => Number(c.deck || 1) === deckNum && c.type === "seat")
        .map((cell, idx) => {
          const seatNum = parseSeatNumber(cell.label, idx + 1);
          const reservation = reservationBySeat.get(seatNum) || null;
          const feeCents = resolveSeatFeeCents(cell, pricingPolicy);
          const isSelected = selectedSeatNumbers.includes(seatNum);
          const isHighlighted = highlightedSeatNumbers.includes(seatNum);
          const isBlocked = cell.status === "blocked";
          const isHeld = reservation?.status === "held";
          const isConfirmed =
            reservation?.status === "confirmed" || reservation?.status === "boarded";
          const isMaskedOtherSeller = Boolean(reservation?.masked_for_seller);
          const isDisabled =
            mode === "readonly" ||
            isBlocked ||
            (mode === "checkout" && (isConfirmed || (isHeld && !isSelected))) ||
            (mode === "workspace" && isMaskedOtherSeller);

          const cx = cell.c + 0.5;
          const cy = cell.r + 0.5;
          const hw = 0.36;
          const hd = 0.36;
          const topZ = z + 0.55;
          const topPts = [
            project(cx - hw, cy - hd, topZ),
            project(cx + hw, cy - hd, topZ),
            project(cx + hw, cy + hd, topZ),
            project(cx - hw, cy + hd, topZ),
          ]
            .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
            .join(" ");
          const frontPts = [
            project(cx - hw, cy + hd, z),
            project(cx + hw, cy + hd, z),
            project(cx + hw, cy + hd, topZ),
            project(cx - hw, cy + hd, topZ),
          ]
            .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
            .join(" ");
          const center = project(cx, cy, topZ);

          return {
            key: `${deckNum}:${cell.r}:${cell.c}`,
            cell,
            seatNum,
            reservation,
            feeCents,
            isSelected,
            isHighlighted,
            isBlocked,
            isHeld,
            isConfirmed,
            isMaskedOtherSeller,
            isDisabled,
            topPts,
            frontPts,
            center,
            depth: center.depth,
          };
        })
        .sort((a, b) => a.depth - b.depth);

      return {
        deckNum,
        label:
          deckNum === 2
            ? layout.deck2_label || "Piso Superior"
            : layout.deck1_label || "Piso Inferior",
        floorPts,
        headerPos,
        cells,
      };
    });

    return { width, height, layers };
  }, [
    perspective,
    decks,
    layout.seat_map,
    layout.cols,
    layout.deck1_label,
    layout.deck2_label,
    reservationBySeat,
    pricingPolicy,
    selectedSeatNumbers,
    highlightedSeatNumbers,
    mode,
  ]);

  const legendNode = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground px-1">
      <span className="inline-flex items-center gap-2">
        <span className="size-3 rounded-sm bg-success/20 border border-success/60" />
        Livre ({stats.free})
      </span>
      {mode === "checkout" && (
        <span className="inline-flex items-center gap-2">
          <span className="size-3 rounded-sm bg-primary" />
          Selecionada ({selectedSeatNumbers.length}
          {maxSelectable ? `/${maxSelectable}` : ""})
        </span>
      )}
      <span className="inline-flex items-center gap-2">
        <span className="size-3 rounded-sm bg-warning/25 border border-warning/60" />
        Reserva 15min ({stats.held})
      </span>
      <span className="inline-flex items-center gap-2">
        <span className="size-3 rounded-sm bg-foreground" />
        Ocupada ({stats.confirmed})
      </span>
      {stats.blocked > 0 && (
        <span className="inline-flex items-center gap-2">
          <span className="size-3 rounded-sm bg-muted border border-dashed border-border" />
          Bloqueada ({stats.blocked})
        </span>
      )}
    </div>
  );

  const chassisNode = (
    <div
      className={cn(
        "w-full max-w-md mx-auto rounded-2xl bg-muted/30 overflow-hidden",
      )}
    >
      {/* Para-brisa / Cabeçalho do Piso */}
      <div
        className={cn(
          "px-4 py-2 border-b flex items-center justify-between text-xs font-mono uppercase tracking-wider",
          coachTheme === "executive_dark"
            ? "bg-foreground text-background border-foreground/20"
            : coachTheme === "panoramic_vip"
              ? "bg-primary/10 text-primary border-primary/20"
              : "bg-muted/50 text-muted-foreground border-border",
        )}
      >
        <span className="font-bold">
          {activeDeck === 2
            ? layout.deck2_label || "Piso Superior · Frente"
            : layout.deck1_label || "Piso Inferior · Cabine"}
        </span>
        <span>Frente ↑</span>
      </div>

      {/* Grade Real (r, c) do Veículo */}
      <div className="p-3 sm:p-4">
        <div
          className="grid gap-2"
          style={{ gridTemplateColumns }}
        >
          {Array.from({ length: deckRowsCount }).map((_, r) =>
            Array.from({ length: deckColsCount }).map((__, c) => {
              const cell = cellGridMap.get(`${r}:${c}`);
              if (!cell) {
                return <div key={`${r}:${c}`} className="h-14" aria-hidden="true" />;
              }

              if (cell.type !== "seat") {
                return <StructuralCell key={`${r}:${c}`} cell={cell} />;
              }

              const seatNum = parseSeatNumber(cell.label, r * deckColsCount + c + 1);
              const reservation = reservationBySeat.get(seatNum) || null;
              const feeCents = resolveSeatFeeCents(cell, pricingPolicy);
              const isSelected = selectedSeatNumbers.includes(seatNum);
              const isHighlighted = highlightedSeatNumbers.includes(seatNum);
              const isBlocked = cell.status === "blocked";
              const isHeld = reservation?.status === "held";
              const isConfirmed =
                reservation?.status === "confirmed" || reservation?.status === "boarded";
              const isMaskedOtherSeller = Boolean(reservation?.masked_for_seller);
              const holdCountdown = isHeld
                ? formatHoldCountdown(reservation?.hold_expires_at, nowMs)
                : null;

              const isDisabled =
                mode === "readonly" ||
                isBlocked ||
                (mode === "checkout" && (isConfirmed || (isHeld && !isSelected))) ||
                (mode === "workspace" && isMaskedOtherSeller);

              const handleClick = () => {
                if (isDisabled) return;
                if (mode === "checkout") {
                  onToggleSeat?.(seatNum, cell, feeCents);
                } else if (mode === "workspace") {
                  onInspectSeat?.(seatNum, cell, reservation, feeCents);
                }
              };

              const seatTitle = isConfirmed
                ? isMaskedOtherSeller
                  ? `Poltrona P-${String(seatNum).padStart(2, "0")} — Ocupada por outro consultor`
                  : `Poltrona P-${String(seatNum).padStart(2, "0")} — ${reservation?.passenger_name || "Ocupada"}`
                : isHeld
                  ? `Poltrona P-${String(seatNum).padStart(2, "0")} — Em reserva temporária (${holdCountdown?.label || "15m"})`
                  : isBlocked
                    ? `Poltrona P-${String(seatNum).padStart(2, "0")} — Bloqueada`
                    : `Poltrona P-${String(seatNum).padStart(2, "0")} Livre${feeCents > 0 ? ` (+${formatMoney(feeCents)})` : ""}`;

              const isDocAlert =
                mode === "workspace" &&
                isConfirmed &&
                !isMaskedOtherSeller &&
                (reservation?.document_status === "missing" ||
                  reservation?.document_status === "expired" ||
                  reservation?.document_status === "warning_6m" ||
                  !reservation?.passenger_document);
              const isBoarded = reservation?.status === "boarded";

              return (
                <button
                  key={`${r}:${c}`}
                  type="button"
                  disabled={isDisabled}
                  onClick={handleClick}
                  aria-label={seatTitle}
                  className={cn(
                    "relative h-14 rounded-xl border px-2 py-1 flex flex-col items-center justify-between transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected || isHighlighted
                      ? "bg-primary text-primary-foreground border-primary cursor-pointer ring-2 ring-primary/40"
                      : isBlocked
                        ? "bg-muted/60 text-muted-foreground border-dashed border-border cursor-not-allowed opacity-70"
                        : isConfirmed
                          ? isMaskedOtherSeller
                            ? "bg-muted text-muted-foreground border-border cursor-not-allowed"
                            : "bg-foreground text-background border-foreground cursor-pointer"
                          : isHeld
                            ? "bg-warning/15 text-warning-strong border-warning/50 cursor-pointer"
                            : "bg-success/10 hover:bg-success/20 text-foreground border-success/40 cursor-pointer",
                  )}
                >
                  {isDocAlert && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1 right-1 size-2 rounded-full bg-warning"
                    />
                  )}
                  {isBoarded && !isDocAlert && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1 right-1 size-2 rounded-full bg-success"
                    />
                  )}
                  <span
                    aria-hidden="true"
                    className={cn(
                      "w-7 h-1 rounded-full",
                      isSelected || isHighlighted
                        ? "bg-primary-foreground/60"
                        : isConfirmed && !isMaskedOtherSeller
                          ? "bg-background/40"
                          : isHeld
                            ? "bg-warning/60"
                            : isBlocked || isMaskedOtherSeller
                              ? "bg-muted-foreground/30"
                              : "bg-success/50",
                    )}
                  />
                  <div className="flex items-center gap-1 mt-1">
                    <span className="font-mono text-xs font-extrabold leading-none tracking-tight">
                      P-{String(seatNum).padStart(2, "0")}
                    </span>
                    {(isSelected || isHighlighted) && <Check className="size-3 shrink-0" />}
                    {isMaskedOtherSeller && <Lock className="size-3 shrink-0 opacity-70" />}
                  </div>

                  {/* Linha inferior contextual: nome, countdown, taxa ou categoria */}
                  <div className="w-full text-center truncate text-2xs font-semibold leading-tight mt-1">
                    {isConfirmed ? (
                      isMaskedOtherSeller ? (
                        <span>Ocupada</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 truncate max-w-full">
                          {reservation?.voucher_code && <Ticket className="size-2.5 shrink-0" />}
                          <span className="truncate">
                            {reservation?.passenger_name?.split(" ")[0] || "Ocupada"}
                          </span>
                        </span>
                      )
                    ) : isHeld ? (
                      <span className="font-mono">
                        {holdCountdown ? holdCountdown.label : "Hold"}
                      </span>
                    ) : isBlocked ? (
                      <span>Bloq.</span>
                    ) : feeCents > 0 ? (
                      <span className="font-mono font-bold">+{formatMoney(feeCents)}</span>
                    ) : (
                      <span className="opacity-75">
                        {cell.category ? SEAT_CATEGORY_LABELS[cell.category] : "Livre"}
                      </span>
                    )}
                  </div>
                </button>
              );
            }),
          )}
        </div>
      </div>

      {/* Rodapé / Traseira do Ônibus */}
      <div className="px-4 py-2 bg-muted/40 border-t border-border flex items-center justify-between text-2xs font-mono uppercase tracking-wider text-muted-foreground">
        <span>Traseira do Veículo</span>
        <span className="inline-flex items-center gap-1">
          <Users className="size-3.5" />
          {stats.confirmed + stats.held}/{stats.total} ocupadas
        </span>
      </div>
    </div>
  );

  const chassis3DNode = deck3DScene ? (
    <div className="w-full max-w-xl mx-auto rounded-2xl bg-muted/30 p-3 sm:p-4 overflow-hidden">
      <svg
        viewBox={`0 0 ${deck3DScene.width} ${deck3DScene.height}`}
        role="img"
        aria-label="Mapa 3D em pisos explodidos das poltronas do veículo"
        className="w-full h-80 select-none"
      >
        {deck3DScene.layers.map((layer) => (
          <g key={layer.deckNum}>
            <polygon
              points={layer.floorPts}
              className="fill-background stroke-border"
              strokeWidth={1.5}
            />
            <text
              x={layer.headerPos.x}
              y={layer.headerPos.y}
              textAnchor="middle"
              className="text-2xs font-mono font-bold fill-muted-foreground uppercase"
            >
              {layer.label}
            </text>
            {layer.cells.map((s) => {
              const handleSeatClick = () => {
                if (s.isDisabled) return;
                if (mode === "checkout") {
                  onToggleSeat?.(s.seatNum, s.cell, s.feeCents);
                } else if (mode === "workspace") {
                  onInspectSeat?.(s.seatNum, s.cell, s.reservation, s.feeCents);
                }
              };
              const ariaText = s.isConfirmed
                ? s.isMaskedOtherSeller
                  ? `Poltrona P-${String(s.seatNum).padStart(2, "0")} — Ocupada`
                  : `Poltrona P-${String(s.seatNum).padStart(2, "0")} — ${s.reservation?.passenger_name || "Ocupada"}`
                : s.isHeld
                  ? `Poltrona P-${String(s.seatNum).padStart(2, "0")} — Reserva temporária`
                  : s.isBlocked
                    ? `Poltrona P-${String(s.seatNum).padStart(2, "0")} — Bloqueada`
                    : `Poltrona P-${String(s.seatNum).padStart(2, "0")} Livre`;

              return (
                <g
                  key={s.key}
                  role="button"
                  tabIndex={s.isDisabled ? -1 : 0}
                  aria-disabled={s.isDisabled}
                  aria-label={ariaText}
                  onClick={handleSeatClick}
                  onKeyDown={(e) => {
                    if (!s.isDisabled && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      handleSeatClick();
                    }
                  }}
                  className={cn(
                    "focus-visible:outline-none",
                    s.isDisabled ? "cursor-not-allowed opacity-70" : "cursor-pointer",
                  )}
                >
                  <polygon
                    points={s.frontPts}
                    className={cn(
                      "stroke-background",
                      s.isSelected || s.isHighlighted
                        ? "fill-primary/80"
                        : s.isBlocked
                          ? "fill-muted"
                          : s.isConfirmed
                            ? s.isMaskedOtherSeller
                              ? "fill-muted-foreground/60"
                              : "fill-foreground/80"
                            : s.isHeld
                              ? "fill-warning/70"
                              : "fill-success/50",
                    )}
                    strokeWidth={0.8}
                  />
                  <polygon
                    points={s.topPts}
                    className={cn(
                      "stroke-background",
                      s.isSelected || s.isHighlighted
                        ? "fill-primary"
                        : s.isBlocked
                          ? "fill-muted"
                          : s.isConfirmed
                            ? s.isMaskedOtherSeller
                              ? "fill-muted-foreground"
                              : "fill-foreground"
                            : s.isHeld
                              ? "fill-warning"
                              : "fill-success/25",
                    )}
                    strokeWidth={1}
                  />
                  <text
                    x={s.center.x}
                    y={s.center.y + 3}
                    textAnchor="middle"
                    className={cn(
                      "text-2xs font-mono font-bold pointer-events-none",
                      s.isSelected || s.isHighlighted || (s.isConfirmed && !s.isMaskedOtherSeller)
                        ? "fill-background"
                        : "fill-foreground",
                    )}
                  >
                    {String(s.seatNum).padStart(2, "0")}
                  </text>
                </g>
              );
            })}
          </g>
        ))}
      </svg>
    </div>
  ) : null;

  const activeChassisNode = perspective === "3d" && chassis3DNode ? chassis3DNode : chassisNode;

  return (
    <div className="space-y-4">
      {/* ── Barra de Resumo, Política de Assento & Hold 15min ── */}
      {!hideSummaryHeader && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-foreground">
                  {layout.name || "Mapa de Poltronas 2D"}
                </span>
                <Badge variant="outline" className="text-2xs font-mono">
                  {stats.free} livres de {stats.total}
                </Badge>
                {isPaidSelection ? (
                  <Badge variant="secondary" className="text-2xs font-semibold">
                    Marcação paga
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-2xs font-semibold text-success border-success/40">
                    Marcação gratuita
                  </Badge>
                )}
              </div>
              {mode === "checkout" && (
                <p className="text-xs text-muted-foreground">
                  {pricingPolicy?.require_payment_to_select_seat
                    ? `Poltronas reservadas ficam bloqueadas por ${pricingPolicy?.seat_hold_minutes || 15} min até a confirmação do pagamento.`
                    : "Selecione as poltronas desejadas para os passageiros."}
                </p>
              )}
              {mode === "workspace" && viewerRole === "seller" && (
                <p className="text-xs text-muted-foreground">
                  Você vê apenas seus clientes. Outras poltronas aparecem como ocupadas.
                </p>
              )}
            </div>
          </div>

          {activeHoldTimer && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-warning/15 border border-warning/40 text-warning-strong">
              <Clock className="size-4 shrink-0" />
              <div className="text-xs font-bold font-mono">
                Reserva ativa: {activeHoldTimer.label}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Fotos Reais & Comodidades do Ônibus (Personalização Visível ao Cliente) ── */}
      {(Boolean(layout.supplier_name) ||
        (Array.isArray(layout.amenities_summary) && layout.amenities_summary.length > 0) ||
        (Array.isArray(layout.coach_photos) && layout.coach_photos.length > 0)) && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {layout.supplier_name && (
              <span className="text-xs font-bold text-foreground">
                Operado por: {layout.supplier_name}
              </span>
            )}
            {Array.isArray(layout.amenities_summary) && layout.amenities_summary.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {layout.amenities_summary.map((item) => (
                  <Badge key={item} variant="outline" className="text-2xs">
                    {item}
                  </Badge>
                ))}
              </div>
            )}
          </div>
          {Array.isArray(layout.coach_photos) && layout.coach_photos.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {layout.coach_photos.slice(0, 4).map((photo, idx) =>
                photo.type === "video" ? (
                  <video
                    key={idx}
                    src={photo.url}
                    controls
                    preload="metadata"
                    className="w-full h-24 object-cover rounded-lg border border-border"
                  />
                ) : (
                  <img
                    key={idx}
                    src={photo.url}
                    alt={photo.caption || `Foto do ônibus ${idx + 1}`}
                    className="w-full h-24 object-cover rounded-lg border border-border"
                  />
                ),
              )}
            </div>
          )}
        </div>
      )}

      {sidebar && isCompact ? (
        <div className="space-y-4">
          <div
            role="tablist"
            aria-label="Visualização"
            className="grid grid-cols-2 gap-1 rounded-xl bg-muted/60 p-1"
          >
            <Button
              type="button"
              role="tab"
              aria-selected={mobileView === "list"}
              variant={mobileView === "list" ? "default" : "ghost"}
              onClick={() => setMobileView("list")}
              className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2"
            >
              <Users className="size-4" />
              <span>Lista</span>
            </Button>
            <Button
              type="button"
              role="tab"
              aria-selected={mobileView === "map"}
              variant={mobileView === "map" ? "default" : "ghost"}
              onClick={() => setMobileView("map")}
              className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2"
            >
              <Bus className="size-4" />
              <span>Mapa 2D</span>
            </Button>
          </div>
          {mobileView === "list" ? (
            sidebar
          ) : (
            <div className="space-y-3">
              {deckTabsNode}
              {legendNode}
              {activeChassisNode}
            </div>
          )}
        </div>
      ) : sidebar ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
          {sidebarPosition === "left" ? (
            <>
              <div className="space-y-4">{sidebar}</div>
              <div className="space-y-3 lg:sticky lg:top-4">
                {deckTabsNode}
                {legendNode}
                {activeChassisNode}
              </div>
            </>
          ) : (
            <>
              <div className="space-y-3 lg:sticky lg:top-4">
                {deckTabsNode}
                {legendNode}
                {activeChassisNode}
              </div>
              <div className="space-y-4">{sidebar}</div>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {deckTabsNode}
          {legendNode}
          {activeChassisNode}
        </div>
      )}
    </div>
  );
}
