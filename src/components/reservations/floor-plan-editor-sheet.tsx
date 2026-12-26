/**
 * floor-plan-editor-sheet.tsx — Editor Espacial da Planta do Salão (2D + 2.5D/3D Isométrico)
 * Estratégia B: modelo único (`store_floor_plans`) com extensões 3D opcionais retrocompatíveis.
 * Permite personalizar salão, malha, mesas, formatos, posicionamento, sobreposições e preview 3D.
 */

import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import {
  LayoutGrid,
  Plus,
  Trash2,
  Armchair,
  CheckCircle2,
  Undo2,
  Redo2,
  RotateCcw,
  RotateCw,
  AlertTriangle,
  Box,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericField } from "@/components/ui/numeric-field";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { saveStoreFloorPlan, DEFAULT_CANONICAL_TABLES } from "@/services/reservations.functions";
import {
  createSpatialHistory,
  detectFloorPlanOverlaps,
  gridToWorld2D,
  normalizeSalonTable,
  projectIsometric3D,
  pushSpatialHistory,
  redoSpatialHistory,
  resolveTableHeightInfo,
  undoSpatialHistory,
  type SalonTableSpatialRecord,
  type SpatialHistoryState,
  type SpatialViewMode,
} from "@/lib/spatial/spatial-core";

export interface SalonTable {
  id: string;
  label: string;
  seats: number;
  col: number;
  row: number;
  shape: "square" | "round" | "wide";
  elevationM?: number;
  heightM?: number;
  widthM?: number;
  depthM?: number;
  rotationDeg?: number;
  floorLevel?: number;
  zone?: string;
  materialTone?: "neutral" | "primary" | "accent" | "warning" | "success" | "muted";
}

interface FloorPlanEditorSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentTables: SalonTable[];
  planName?: string;
  initialGridCols?: number;
  initialGridRows?: number;
  onSaveSuccess: () => void;
}

const SHAPE_LABELS: Record<"square" | "round" | "wide", string> = {
  square: "Quadrada",
  round: "Redonda",
  wide: "Comprida (Varanda)",
};

function sanitizeTables(input: SalonTable[] | undefined): SalonTable[] {
  const source =
    input && input.length > 0 ? input : (DEFAULT_CANONICAL_TABLES as SalonTable[]);
  return source.map((t, idx) =>
    normalizeSalonTable(t as unknown as Record<string, unknown>, idx) as unknown as SalonTable,
  );
}

export function FloorPlanEditorSheet({
  open,
  onOpenChange,
  currentTables,
  planName = "Salão Principal",
  initialGridCols = 4,
  initialGridRows = 3,
  onSaveSuccess,
}: FloorPlanEditorSheetProps) {
  const [history, setHistory] = useState<SpatialHistoryState<SalonTable[]>>(() =>
    createSpatialHistory(sanitizeTables(currentTables)),
  );
  const [salonName, setSalonName] = useState(planName);
  const [gridCols, setGridCols] = useState(initialGridCols);
  const [gridRows, setGridRows] = useState(initialGridRows);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [activeFloorLevel, setActiveFloorLevel] = useState<number>(1);
  const [viewMode, setViewMode] = useState<SpatialViewMode>("2d");
  const [yawDeg, setYawDeg] = useState(35);
  const [isSaving, setIsSaving] = useState(false);

  const tables = history.present;

  const floorLevels = useMemo(() => {
    const levels = Array.from(
      new Set(
        tables.map((t) =>
          typeof t.floorLevel === "number" && Number.isFinite(t.floorLevel) ? t.floorLevel : 1,
        ),
      ),
    ).sort((a, b) => a - b);
    return levels.length > 0 ? levels : [1];
  }, [tables]);

  useEffect(() => {
    if (!floorLevels.includes(activeFloorLevel)) {
      setActiveFloorLevel(floorLevels[0] ?? 1);
    }
  }, [floorLevels, activeFloorLevel]);

  const activeFloorTables = useMemo(
    () =>
      tables.filter(
        (t) =>
          (typeof t.floorLevel === "number" && Number.isFinite(t.floorLevel)
            ? t.floorLevel
            : 1) === activeFloorLevel,
      ),
    [tables, activeFloorLevel],
  );

  const outOfBoundsIds = useMemo(() => {
    const set = new Set<string>();
    for (const t of tables) {
      if (t.col < 1 || t.col > gridCols || t.row < 1 || t.row > gridRows) {
        set.add(t.id);
      }
    }
    return set;
  }, [tables, gridCols, gridRows]);

  useEffect(() => {
    if (!open) return;
    const initial = sanitizeTables(currentTables);
    const maxCol = initial.reduce((acc, t) => Math.max(acc, t.col || 1), initialGridCols);
    const maxRow = initial.reduce((acc, t) => Math.max(acc, t.row || 1), initialGridRows);
    setHistory(createSpatialHistory(initial));
    setSalonName(planName || "Salão Principal");
    setGridCols(Math.min(12, Math.max(2, maxCol)));
    setGridRows(Math.min(12, Math.max(2, maxRow)));
    setSelectedTableId(initial[0]?.id ?? null);
  }, [open, currentTables, planName, initialGridCols, initialGridRows]);

  const overlaps = useMemo(() => detectFloorPlanOverlaps(tables), [tables]);
  const overlappingIds = useMemo(() => {
    const set = new Set<string>();
    for (const issue of overlaps) {
      for (const id of issue.tableIds) set.add(id);
    }
    return set;
  }, [overlaps]);

  const selectedTable = useMemo(
    () => tables.find((t) => t.id === selectedTableId) || null,
    [tables, selectedTableId],
  );

  const commitTables = (next: SalonTable[]) => {
    setHistory((prev) => pushSpatialHistory(prev, next));
  };

  const handleAddTable = () => {
    const nextNum = tables.length + 1;
    const pad = nextNum < 10 ? `0${nextNum}` : `${nextNum}`;
    const occupied = new Set(activeFloorTables.map((t) => `${t.col}:${t.row}`));
    let targetCol = 1;
    let targetRow = 1;
    let placed = false;
    for (let r = 1; r <= gridRows && !placed; r++) {
      for (let c = 1; c <= gridCols && !placed; c++) {
        if (!occupied.has(`${c}:${r}`)) {
          targetCol = c;
          targetRow = r;
          placed = true;
        }
      }
    }
    if (!placed) {
      targetCol = ((activeFloorTables.length) % gridCols) + 1;
      targetRow = Math.min(gridRows, Math.floor(activeFloorTables.length / gridCols) + 1);
    }
    const newTable: SalonTable = {
      id: `t_${Date.now()}`,
      label: `Mesa ${pad}`,
      seats: 4,
      col: targetCol,
      row: targetRow,
      shape: "square",
      floorLevel: activeFloorLevel,
    };
    commitTables([...tables, newTable]);
    setSelectedTableId(newTable.id);
  };

  const handleRemoveTable = (id: string) => {
    if (tables.length <= 1) {
      toast.error("O salão deve ter ao menos 1 mesa cadastrada.");
      return;
    }
    const next = tables.filter((t) => t.id !== id);
    commitTables(next);
    if (selectedTableId === id) {
      setSelectedTableId(next[0]?.id ?? null);
    }
  };

  const handleUpdateTable = (id: string, updates: Partial<SalonTable>) => {
    const next = tables.map((t) => (t.id === id ? { ...t, ...updates } : t));
    commitTables(next);
  };

  const handleCellClick = (col: number, row: number) => {
    const occupant = activeFloorTables.find((t) => t.col === col && t.row === row);
    if (occupant) {
      setSelectedTableId(occupant.id);
      return;
    }
    if (selectedTableId) {
      handleUpdateTable(selectedTableId, { col, row, floorLevel: activeFloorLevel });
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await saveStoreFloorPlan({
        data: {
          name: salonName.trim() || "Salão Principal",
          grid_cols: gridCols,
          grid_rows: gridRows,
          tables: tables.map((t, idx) =>
            normalizeSalonTable(t as unknown as Record<string, unknown>, idx) as SalonTableSpatialRecord,
          ),
        },
      });

      toast.success("Planta do salão salva com sucesso!");
      onSaveSuccess();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err.message || "Erro ao salvar planta do salão.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetDefaults = () => {
    const next = sanitizeTables(DEFAULT_CANONICAL_TABLES as SalonTable[]);
    commitTables(next);
    setGridCols(4);
    setGridRows(3);
    setSelectedTableId(next[0]?.id ?? null);
    toast.info("Layout restaurado para os 12 lugares padrão.");
  };

  // Projeção isométrica/3D determinística (mesma fonte de verdade do 2D)
  const isoScene = useMemo(() => {
    const width = 640;
    const height = 340;
    const centerWorldX = gridCols / 2;
    const centerWorldY = gridRows / 2;
    const pitchDeg = viewMode === "3d" ? 32 : 46;
    const scale = Math.max(36, Math.min(72, 320 / Math.max(gridCols, gridRows)));
    const params = {
      yawDeg,
      pitchDeg,
      scale,
      originX: width / 2,
      originY: height / 2 + 24,
    };

    const project = (wx: number, wy: number, wz: number) =>
      projectIsometric3D({ x: wx - centerWorldX, y: wy - centerWorldY, z: wz }, params);

    const floorCorners = [
      project(0, 0, 0),
      project(gridCols, 0, 0),
      project(gridCols, gridRows, 0),
      project(0, gridRows, 0),
    ];

    const gridLines: Array<{ key: string; x1: number; y1: number; x2: number; y2: number }> = [];
    for (let c = 0; c <= gridCols; c++) {
      const a = project(c, 0, 0);
      const b = project(c, gridRows, 0);
      gridLines.push({ key: `c-${c}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    }
    for (let r = 0; r <= gridRows; r++) {
      const a = project(0, r, 0);
      const b = project(gridCols, r, 0);
      gridLines.push({ key: `r-${r}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    }

    const volumes = tables
      .map((t) => {
        const center = gridToWorld2D({ col: t.col, row: t.row }, 1);
        const hInfo = resolveTableHeightInfo(t);
        const baseZ = typeof t.elevationM === "number" ? t.elevationM : 0;
        const topZ = baseZ + hInfo.heightM * 0.6;
        const halfW = t.shape === "wide" ? 0.42 : 0.34;
        const halfD = t.shape === "round" ? 0.32 : 0.34;

        const b0 = project(center.x - halfW, center.y - halfD, baseZ);
        const b1 = project(center.x + halfW, center.y - halfD, baseZ);
        const b2 = project(center.x + halfW, center.y + halfD, baseZ);
        const b3 = project(center.x - halfW, center.y + halfD, baseZ);
        const t0 = project(center.x - halfW, center.y - halfD, topZ);
        const t1 = project(center.x + halfW, center.y - halfD, topZ);
        const t2 = project(center.x + halfW, center.y + halfD, topZ);
        const t3 = project(center.x - halfW, center.y + halfD, topZ);
        const topCenter = project(center.x, center.y, topZ);

        const toPts = (pts: Array<{ x: number; y: number }>) =>
          pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

        return {
          table: t,
          depth: topCenter.depth,
          heightSource: hInfo.source,
          heightM: hInfo.heightM,
          topFace: toPts([t0, t1, t2, t3]),
          frontFace: toPts([b3, b2, t2, t3]),
          sideFace: toPts([b1, b2, t2, t1]),
          leftFace: toPts([b0, b3, t3, t0]),
          labelPos: topCenter,
          isOverlap: overlappingIds.has(t.id),
        };
      })
      .sort((a, b) => a.depth - b.depth);

    const floorPts = floorCorners.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    return { width, height, floorPts, gridLines, volumes };
  }, [tables, gridCols, gridRows, viewMode, yawDeg, overlappingIds]);

  const totalSeats = tables.reduce((acc, t) => acc + (t.seats || 0), 0);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        size="wide"
        className="w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl xl:max-w-6xl p-0 flex flex-col justify-between overscroll-contain"
      >
        <SheetHeader className="p-6 border-b border-border/80">
          <div className="flex items-center gap-2 text-xs font-bold font-mono text-primary uppercase tracking-wider">
            <LayoutGrid className="size-4" />
            <span>Gestão do Salão · 2D e 3D</span>
          </div>
          <SheetTitle className="text-base font-bold text-foreground">
            Planta do Salão
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            Configure salão, malha, posição das mesas, formatos e propriedades espaciais 3D opcionais.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto no-scrollbar p-4 sm:p-6 space-y-6">
          {/* Configuração Global do Salão & Malha */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pb-4 border-b border-border/70">
            <div className="sm:col-span-6 space-y-1">
              <label
                htmlFor="floor-plan-name"
                className="text-2xs font-mono font-bold uppercase text-muted-foreground"
              >
                Nome do Salão
              </label>
              <Input
                id="floor-plan-name"
                value={salonName}
                onChange={(e) => setSalonName(e.target.value)}
                placeholder="Ex: Salão Principal"
                className="h-11 min-h-11 rounded-lg bg-background font-semibold text-xs"
              />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label
                htmlFor="floor-plan-cols"
                className="text-2xs font-mono font-bold uppercase text-muted-foreground"
              >
                Colunas (X)
              </label>
              <NumericField
                id="floor-plan-cols"
                value={gridCols}
                min={2}
                max={12}
                onChange={(val) => setGridCols(Math.min(12, Math.max(2, val)))}
                className="h-11 min-h-11 rounded-lg bg-background font-mono text-xs font-bold"
              />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label
                htmlFor="floor-plan-rows"
                className="text-2xs font-mono font-bold uppercase text-muted-foreground"
              >
                Linhas (Y)
              </label>
              <NumericField
                id="floor-plan-rows"
                value={gridRows}
                min={2}
                max={12}
                onChange={(val) => setGridRows(Math.min(12, Math.max(2, val)))}
                className="h-11 min-h-11 rounded-lg bg-background font-mono text-xs font-bold"
              />
            </div>
          </div>

          {/* Barra de Ações, Histórico Compartilhado e Modo 2D / 2.5D / 3D */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="text-xs font-mono">
                {tables.length} mesas
              </Badge>
              <Badge variant="secondary" className="text-xs font-mono">
                {totalSeats} lugares
              </Badge>
              {overlaps.length > 0 && (
                <Badge variant="destructive" className="text-xs gap-1">
                  <AlertTriangle className="size-3.5" />
                  <span>{overlaps.length} sobreposição</span>
                </Badge>
              )}
              {outOfBoundsIds.size > 0 && (
                <Badge variant="destructive" className="text-xs gap-1">
                  <AlertTriangle className="size-3.5" />
                  <span>{outOfBoundsIds.size} fora da grade</span>
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Modo de visualização da planta"
                className="flex items-center gap-1 p-1 rounded-xl bg-muted/50"
              >
                {(["2d", "2.5d", "3d"] as SpatialViewMode[]).map((mode) => (
                  <Button
                    key={mode}
                    type="button"
                    variant={viewMode === mode ? "default" : "ghost"}
                    aria-pressed={viewMode === mode}
                    onClick={() => setViewMode(mode)}
                    className="h-11 min-h-11 px-3 rounded-lg text-xs font-mono font-bold focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {mode.toUpperCase()}
                  </Button>
                ))}
              </div>

              <Button
                type="button"
                variant="outline"
                disabled={history.past.length === 0}
                onClick={() => setHistory((prev) => undoSpatialHistory(prev))}
                aria-label="Desfazer alteração"
                className="size-11 min-h-11 min-w-11 p-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Undo2 className="size-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={history.future.length === 0}
                onClick={() => setHistory((prev) => redoSpatialHistory(prev))}
                aria-label="Refazer alteração"
                className="size-11 min-h-11 min-w-11 p-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Redo2 className="size-4" />
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={handleResetDefaults}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
              >
                Padrão
              </Button>
              <Button
                type="button"
                onClick={handleAddTable}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-4" />
                <span>Adicionar Mesa</span>
              </Button>
            </div>
          </div>

          {/* Superfície Espacial Interativa (2D Grid ou 2.5D/3D Isométrico) */}
          <div className="space-y-3">
            {floorLevels.length > 1 && (
              <div
                role="tablist"
                aria-label="Níveis ou pisos do salão"
                className="flex flex-wrap items-center gap-2"
              >
                {floorLevels.map((lvl) => (
                  <Button
                    key={lvl}
                    type="button"
                    role="tab"
                    aria-selected={activeFloorLevel === lvl}
                    variant={activeFloorLevel === lvl ? "default" : "outline"}
                    onClick={() => setActiveFloorLevel(lvl)}
                    className="h-11 min-h-11 px-4 rounded-lg text-xs font-mono font-bold focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Piso {lvl}
                  </Button>
                ))}
              </div>
            )}
            {viewMode === "2d" ? (
              <div className="rounded-xl bg-muted/30 p-3 sm:p-4 space-y-2">
                <p className="text-xs text-muted-foreground">
                  Selecione uma mesa e clique em uma célula vazia para movê-la na grade
                  {floorLevels.length > 1 ? ` (Piso ${activeFloorLevel}).` : "."}
                </p>
                <div
                  className="grid gap-2 pb-1"
                  style={{
                    gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))`,
                  }}
                >
                  {Array.from({ length: gridRows }).map((_, rIdx) =>
                    Array.from({ length: gridCols }).map((__, cIdx) => {
                      const col = cIdx + 1;
                      const row = rIdx + 1;
                      const cellTables = activeFloorTables.filter((t) => t.col === col && t.row === row);
                      const occupant = cellTables[0] || null;
                      const isSelected = Boolean(occupant && occupant.id === selectedTableId);
                      const isOverlap = cellTables.length > 1;

                      return (
                        <button
                          key={`${col}:${row}`}
                          type="button"
                          onClick={() => handleCellClick(col, row)}
                          aria-label={
                            occupant
                              ? `${occupant.label} (${occupant.seats} lugares) em C${col}, L${row}`
                              : `Célula vazia C${col}, L${row}`
                          }
                          className={cn(
                            "h-20 min-h-11 rounded-xl border border-dashed p-2 flex flex-col items-center justify-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            occupant
                              ? isOverlap
                                ? "border-destructive bg-destructive/15 text-foreground"
                                : isSelected
                                  ? "border-solid border-primary bg-primary text-primary-foreground"
                                  : "border-solid border-border bg-background text-foreground hover:border-primary/60"
                              : "border-border/70 bg-transparent text-muted-foreground hover:bg-muted/50",
                          )}
                        >
                          {occupant ? (
                            <>
                              <span
                                className={cn(
                                  "text-xs font-bold truncate max-w-full",
                                  occupant.shape === "round" && "rounded-full",
                                )}
                              >
                                {occupant.label}
                              </span>
                              <span className="text-2xs font-mono opacity-80">
                                {occupant.seats} lug · {cellTables.length > 1 ? `${cellTables.length}x` : SHAPE_LABELS[occupant.shape].split(" ")[0]}
                              </span>
                            </>
                          ) : (
                            <span className="text-2xs font-mono opacity-60">
                              {col},{row}
                            </span>
                          )}
                        </button>
                      );
                    }),
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-muted/30 p-3 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Box className="size-4 text-primary" />
                    <span>
                      Perspectiva {viewMode.toUpperCase()} · Alturas sem valor informado usam espessura visual padrão.
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setYawDeg((prev) => (prev - 15 + 360) % 360)}
                      aria-label="Girar planta à esquerda"
                      className="h-11 min-h-11 px-3 rounded-lg gap-1 text-xs focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <RotateCcw className="size-4" />
                      <span>-15</span>
                    </Button>
                    <Badge variant="outline" className="text-2xs font-mono h-11 flex items-center px-3">
                      {yawDeg}°
                    </Badge>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setYawDeg((prev) => (prev + 15) % 360)}
                      aria-label="Girar planta à direita"
                      className="h-11 min-h-11 px-3 rounded-lg gap-1 text-xs focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <RotateCw className="size-4" />
                      <span>+15</span>
                    </Button>
                  </div>
                </div>

                <div className="w-full overflow-hidden">
                  <svg
                    viewBox={`0 0 ${isoScene.width} ${isoScene.height}`}
                    role="img"
                    aria-label="Prévia isométrica 3D da planta do salão"
                    className="w-full h-72 select-none"
                  >
                    <polygon
                      points={isoScene.floorPts}
                      className="fill-muted stroke-border"
                      strokeWidth={1.5}
                    />
                    {isoScene.gridLines.map((line) => (
                      <line
                        key={line.key}
                        x1={line.x1}
                        y1={line.y1}
                        x2={line.x2}
                        y2={line.y2}
                        className="stroke-border"
                        strokeWidth={1}
                        strokeDasharray="3 3"
                      />
                    ))}
                    {isoScene.volumes.map((vol) => {
                      const isSelected = vol.table.id === selectedTableId;
                      return (
                        <g
                          key={vol.table.id}
                          role="button"
                          tabIndex={0}
                          aria-label={`${vol.table.label} (${vol.table.seats} lugares, altura ${vol.heightM}m ${vol.heightSource === "user_configured" ? "configurada" : "visual"})`}
                          onClick={() => setSelectedTableId(vol.table.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedTableId(vol.table.id);
                            }
                          }}
                          className="cursor-pointer focus-visible:outline-none"
                        >
                          <polygon
                            points={vol.leftFace}
                            className={cn(
                              "stroke-background",
                              vol.isOverlap
                                ? "fill-destructive/60"
                                : isSelected
                                  ? "fill-primary/70"
                                  : "fill-muted-foreground/30",
                            )}
                            strokeWidth={1}
                          />
                          <polygon
                            points={vol.sideFace}
                            className={cn(
                              "stroke-background",
                              vol.isOverlap
                                ? "fill-destructive/75"
                                : isSelected
                                  ? "fill-primary/80"
                                  : "fill-muted-foreground/45",
                            )}
                            strokeWidth={1}
                          />
                          <polygon
                            points={vol.frontFace}
                            className={cn(
                              "stroke-background",
                              vol.isOverlap
                                ? "fill-destructive/85"
                                : isSelected
                                  ? "fill-primary/90"
                                  : "fill-muted-foreground/55",
                            )}
                            strokeWidth={1}
                          />
                          <polygon
                            points={vol.topFace}
                            className={cn(
                              "stroke-foreground/40",
                              vol.isOverlap
                                ? "fill-destructive"
                                : isSelected
                                  ? "fill-primary"
                                  : "fill-background",
                            )}
                            strokeWidth={isSelected ? 2 : 1}
                          />
                          <text
                            x={vol.labelPos.x}
                            y={vol.labelPos.y + 4}
                            textAnchor="middle"
                            className={cn(
                              "text-2xs font-mono font-bold pointer-events-none",
                              vol.isOverlap || isSelected
                                ? "fill-primary-foreground"
                                : "fill-foreground",
                            )}
                          >
                            {vol.table.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>
            )}
          </div>

          {/* Inspetor da Mesa Selecionada (Compartilhado entre 2D, 2.5D e 3D) */}
          {selectedTable && (
            <div className="p-4 rounded-xl bg-muted/30 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Armchair className="size-4 text-primary" />
                  <span className="text-xs font-bold text-foreground">
                    Propriedades: {selectedTable.label}
                  </span>
                  <Badge variant="outline" className="text-2xs font-mono">
                    {resolveTableHeightInfo(selectedTable).source === "user_configured"
                      ? "Altura real"
                      : "Altura visual padrão"}
                  </Badge>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => handleRemoveTable(selectedTable.id)}
                  aria-label={`Remover ${selectedTable.label}`}
                  className="h-11 min-h-11 px-3 rounded-lg text-destructive hover:text-destructive gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="size-4" />
                  <span>Remover</span>
                </Button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="col-span-2 space-y-1">
                  <label className="text-2xs font-mono font-bold uppercase text-muted-foreground">
                    Identificação
                  </label>
                  <Input
                    value={selectedTable.label}
                    onChange={(e) =>
                      handleUpdateTable(selectedTable.id, { label: e.target.value })
                    }
                    className="h-11 min-h-11 rounded-lg bg-background font-bold text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-2xs font-mono font-bold uppercase text-muted-foreground">
                    Lugares
                  </label>
                  <NumericField
                    value={selectedTable.seats}
                    min={1}
                    max={50}
                    onChange={(val) =>
                      handleUpdateTable(selectedTable.id, { seats: val })
                    }
                    className="h-11 min-h-11 rounded-lg bg-background font-mono text-xs font-bold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-2xs font-mono font-bold uppercase text-muted-foreground">
                    Formato
                  </label>
                  <Select
                    value={selectedTable.shape}
                    onValueChange={(val) =>
                      handleUpdateTable(selectedTable.id, {
                        shape: val as "square" | "round" | "wide",
                      })
                    }
                  >
                    <SelectTrigger className="h-11 min-h-11 rounded-lg bg-background text-xs font-semibold">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="square">Quadrada</SelectItem>
                      <SelectItem value="round">Redonda</SelectItem>
                      <SelectItem value="wide">Comprida (Varanda)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="text-2xs font-mono font-bold uppercase text-muted-foreground">
                    Coluna (X)
                  </label>
                  <NumericField
                    value={selectedTable.col}
                    min={1}
                    max={gridCols}
                    onChange={(val) =>
                      handleUpdateTable(selectedTable.id, { col: val })
                    }
                    className="h-11 min-h-11 rounded-lg bg-background font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-2xs font-mono font-bold uppercase text-muted-foreground">
                    Linha (Y)
                  </label>
                  <NumericField
                    value={selectedTable.row}
                    min={1}
                    max={gridRows}
                    onChange={(val) =>
                      handleUpdateTable(selectedTable.id, { row: val })
                    }
                    className="h-11 min-h-11 rounded-lg bg-background font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-2xs font-mono font-bold uppercase text-muted-foreground">
                    Altura 3D (m)
                  </label>
                  <NumericField
                    value={selectedTable.heightM ?? 0.75}
                    min={0.2}
                    max={5}
                    allowDecimal
                    precision={2}
                    onChange={(val) =>
                      handleUpdateTable(selectedTable.id, { heightM: val })
                    }
                    className="h-11 min-h-11 rounded-lg bg-background font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-2xs font-mono font-bold uppercase text-muted-foreground">
                    Elevação (m)
                  </label>
                  <NumericField
                    value={selectedTable.elevationM ?? 0}
                    min={0}
                    max={20}
                    allowDecimal
                    precision={2}
                    onChange={(val) =>
                      handleUpdateTable(selectedTable.id, { elevationM: val })
                    }
                    className="h-11 min-h-11 rounded-lg bg-background font-mono text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-2xs font-mono font-bold uppercase text-muted-foreground">
                    Rotação (°)
                  </label>
                  <NumericField
                    value={selectedTable.rotationDeg ?? 0}
                    min={0}
                    max={360}
                    onChange={(val) =>
                      handleUpdateTable(selectedTable.id, { rotationDeg: val })
                    }
                    className="h-11 min-h-11 rounded-lg bg-background font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-2xs font-mono font-bold uppercase text-muted-foreground">
                    Nível / Piso
                  </label>
                  <NumericField
                    value={selectedTable.floorLevel ?? 1}
                    min={0}
                    max={20}
                    onChange={(val) =>
                      handleUpdateTable(selectedTable.id, { floorLevel: val })
                    }
                    className="h-11 min-h-11 rounded-lg bg-background font-mono text-xs"
                  />
                </div>
                <div className="col-span-2 space-y-1">
                  <label className="text-2xs font-mono font-bold uppercase text-muted-foreground">
                    Zona / Ambiente
                  </label>
                  <Input
                    value={typeof selectedTable.zone === "string" ? selectedTable.zone : ""}
                    onChange={(e) =>
                      handleUpdateTable(selectedTable.id, { zone: e.target.value })
                    }
                    placeholder="Ex: Varanda, Mezanino, Interno"
                    className="h-11 min-h-11 rounded-lg bg-background text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Lista Rápida de Todas as Mesas */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-mono">
              Todas as Mesas ({tables.length})
            </h3>
            <div className="divide-y divide-border/70">
              {tables.map((t) => {
                const isSelected = t.id === selectedTableId;
                const isOverlap = overlappingIds.has(t.id);
                return (
                  <div
                    key={t.id}
                    className={cn(
                      "py-2 px-2 flex flex-wrap items-center justify-between gap-2 rounded-lg transition-colors",
                      isSelected && "bg-primary/10",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedTableId(t.id)}
                      className="flex items-center gap-3 text-left min-h-11 px-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Armchair className="size-4 text-primary shrink-0" />
                      <div>
                        <span className="text-xs font-bold text-foreground block">
                          {t.label}
                        </span>
                        <span className="text-2xs font-mono text-muted-foreground">
                          C{t.col}, L{t.row} · {t.seats} lugares · {SHAPE_LABELS[t.shape]}
                        </span>
                      </div>
                      {isOverlap && (
                        <Badge variant="destructive" className="text-2xs">
                          Conflito
                        </Badge>
                      )}
                      {outOfBoundsIds.has(t.id) && (
                        <Badge variant="destructive" className="text-2xs">
                          Fora da grade
                        </Badge>
                      )}
                    </button>

                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => handleRemoveTable(t.id)}
                      aria-label={`Excluir ${t.label}`}
                      className="size-11 min-h-11 min-w-11 p-0 text-muted-foreground hover:text-destructive rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <SheetFooter className="p-4 sm:p-6 border-t border-border/80 flex sm:flex-row gap-2 justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="h-11 min-h-11 px-5 rounded-lg text-xs font-bold focus-visible:ring-2 focus-visible:ring-ring"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            className="h-11 min-h-11 px-6 rounded-lg bg-primary text-primary-foreground text-xs font-bold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CheckCircle2 className="size-4" />
            <span>{isSaving ? "Salvando..." : "Salvar Planta do Salão"}</span>
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
