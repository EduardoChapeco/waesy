/**
 * spatial-core.ts — Shared Spatial Math, Coordinate Systems, Dimensional Extensions
 * & Shared Command History Engine for Waesy Spatial Domains.
 *
 * Architectural Strategy B (Shared Domain Model + Optional Dimensional Extensions):
 * - Preserves 100% compatibility with existing 2D records (`store_floor_plans`, `vehicle_layouts`,
 *   and MapLibre WGS84 features).
 * - Never invents physical dimensions: `dimensionSource` distinguishes real user-configured
 *   metrics from visual-only extrusion defaults.
 * - Zero external heavy 3D dependencies (keeps Cloudflare Worker and client chunks lean).
 */

export type SpatialCoordinateSystem =
  | "wgs84_geo"
  | "cartesian_grid_2d"
  | "cartesian_metric_3d"
  | "discrete_deck_matrix";

export type SpatialViewMode = "2d" | "2.5d" | "3d";

export type SpatialDimensionSource = "user_configured" | "visual_default";

export interface Spatial3DExtension {
  elevationM?: number;
  heightM?: number;
  widthM?: number;
  depthM?: number;
  rotationDeg?: number;
  floorLevel?: number;
  zone?: string;
  materialTone?: "neutral" | "primary" | "accent" | "warning" | "success" | "muted";
  dimensionSource?: SpatialDimensionSource;
}

export interface SpatialCameraPreset {
  mode: SpatialViewMode;
  pitchDeg: number;
  bearingDeg: number;
  label: string;
}

export const MAP_CAMERA_PRESETS: Record<SpatialViewMode, SpatialCameraPreset> = {
  "2d": { mode: "2d", pitchDeg: 0, bearingDeg: 0, label: "2D" },
  "2.5d": { mode: "2.5d", pitchDeg: 40, bearingDeg: -12, label: "2.5D" },
  "3d": { mode: "3d", pitchDeg: 58, bearingDeg: -24, label: "3D" },
};

export interface SalonTableSpatialRecord {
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
  /** Preserves any unrecognized custom keys from historical JSONB documents. */
  [extra: string]: unknown;
}

export interface GridPoint {
  col: number;
  row: number;
}

export interface WorldPoint2D {
  x: number;
  y: number;
}

export interface Point3D {
  x: number;
  y: number;
  /** Vertical axis (up / elevation). */
  z: number;
}

export interface ProjectedPoint2D {
  x: number;
  y: number;
  /** Camera depth used for deterministic painter's-algorithm z-sorting. */
  depth: number;
}

export interface ProjectionParams {
  /** Horizontal orbit angle in degrees (default 35° isometric). */
  yawDeg: number;
  /** Vertical tilt angle in degrees (0° = flat side, 90° = top-down 2D). */
  pitchDeg: number;
  /** Uniform pixel scale factor per world unit. */
  scale: number;
  /** Screen origin offset X in px. */
  originX: number;
  /** Screen origin offset Y in px. */
  originY: number;
}

export const DEFAULT_ISOMETRIC_PROJECTION: ProjectionParams = {
  yawDeg: 35,
  pitchDeg: 36,
  scale: 1,
  originX: 0,
  originY: 0,
};

/**
 * Exact invertible transform between 1-based discrete grid coordinates (col, row)
 * and 2D world-space cell centers.
 */
export function gridToWorld2D(point: GridPoint, cellSize = 1): WorldPoint2D {
  const safeCell = Number.isFinite(cellSize) && cellSize > 0 ? cellSize : 1;
  return {
    x: (point.col - 0.5) * safeCell,
    y: (point.row - 0.5) * safeCell,
  };
}

export function world2DToGrid(
  point: WorldPoint2D,
  cellSize = 1,
  maxCols?: number,
  maxRows?: number,
): GridPoint {
  const safeCell = Number.isFinite(cellSize) && cellSize > 0 ? cellSize : 1;
  let col = Math.floor(point.x / safeCell) + 1;
  let row = Math.floor(point.y / safeCell) + 1;
  if (!Number.isFinite(col) || col < 1) col = 1;
  if (!Number.isFinite(row) || row < 1) row = 1;
  if (typeof maxCols === "number" && maxCols >= 1) col = Math.min(maxCols, col);
  if (typeof maxRows === "number" && maxRows >= 1) row = Math.min(maxRows, row);
  return { col, row };
}

/**
 * Deterministic orthographic 3D projection (yaw around vertical Z axis, then tilt by pitch).
 * - pitchDeg = 90 -> exact top-down 2D view
 * - pitchDeg = 35..40, yawDeg = 30..45 -> classic axonometric/isometric 2.5D/3D view
 */
export function projectIsometric3D(
  point: Point3D,
  params: ProjectionParams = DEFAULT_ISOMETRIC_PROJECTION,
): ProjectedPoint2D {
  const yawRad = (params.yawDeg * Math.PI) / 180;
  const pitchRad = (params.pitchDeg * Math.PI) / 180;
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);

  // Rotate around Z (horizontal plane X/Y)
  const rx = point.x * cosY - point.y * sinY;
  const ry = point.x * sinY + point.y * cosY;

  // Tilt around X by pitch
  const screenX = rx * params.scale + params.originX;
  const screenY = (ry * sinP - point.z * cosP) * params.scale + params.originY;
  const depth = ry * cosP + point.z * sinP;

  return { x: screenX, y: screenY, depth };
}

/**
 * Exact inverse of `projectIsometric3D` on a fixed horizontal plane `z = planeZ`
 * (used for ray-free ground-plane picking / hit testing in 2.5D/3D views).
 */
export function unprojectToHorizontalPlane(
  screenX: number,
  screenY: number,
  planeZ = 0,
  params: ProjectionParams = DEFAULT_ISOMETRIC_PROJECTION,
): WorldPoint2D | null {
  const safeScale = Number.isFinite(params.scale) && Math.abs(params.scale) > 1e-6 ? params.scale : 1;
  const yawRad = (params.yawDeg * Math.PI) / 180;
  const pitchRad = (params.pitchDeg * Math.PI) / 180;
  const sinP = Math.sin(pitchRad);
  if (Math.abs(sinP) < 1e-4) return null;

  const rx = (screenX - params.originX) / safeScale;
  const ry = ((screenY - params.originY) / safeScale + planeZ * Math.cos(pitchRad)) / sinP;

  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const x = rx * cosY + ry * sinY;
  const y = -rx * sinY + ry * cosY;

  return { x, y };
}

/**
 * Normalizes a legacy or extended floor-plan table without discarding unknown custom keys
 * or fabricating physical 3D metrics.
 */
export function normalizeSalonTable(
  raw: Record<string, unknown>,
  fallbackIndex = 0,
): SalonTableSpatialRecord {
  const rawShape = String(raw.shape || "square").toLowerCase();
  const shape: "square" | "round" | "wide" =
    rawShape === "round" ? "round" : rawShape === "wide" || rawShape === "rectangle" ? "wide" : "square";

  const seatsNum = Number(raw.seats);
  const colNum = Number(raw.col);
  const rowNum = Number(raw.row);

  const normalized: SalonTableSpatialRecord = {
    ...raw,
    id: String(raw.id || `t_${fallbackIndex + 1}`),
    label: String(raw.label || `Mesa ${String(fallbackIndex + 1).padStart(2, "0")}`),
    seats: Number.isFinite(seatsNum) && seatsNum >= 1 ? Math.round(seatsNum) : 2,
    col: Number.isFinite(colNum) && colNum >= 1 ? Math.round(colNum) : 1,
    row: Number.isFinite(rowNum) && rowNum >= 1 ? Math.round(rowNum) : 1,
    shape,
  };

  if (raw.heightM !== undefined) {
    const h = Number(raw.heightM);
    normalized.heightM = Number.isFinite(h) && h > 0 ? Math.min(10, Math.max(0.2, h)) : undefined;
  }
  if (raw.elevationM !== undefined) {
    const el = Number(raw.elevationM);
    normalized.elevationM = Number.isFinite(el) ? Math.min(50, Math.max(0, el)) : undefined;
  }
  if (raw.rotationDeg !== undefined) {
    const rot = Number(raw.rotationDeg);
    normalized.rotationDeg = Number.isFinite(rot) ? ((rot % 360) + 360) % 360 : undefined;
  }
  if (raw.floorLevel !== undefined) {
    const fl = Number(raw.floorLevel);
    normalized.floorLevel = Number.isFinite(fl) ? Math.round(fl) : undefined;
  }
  if (raw.zone !== undefined) {
    const z = String(raw.zone || "").trim();
    normalized.zone = z || undefined;
  }

  return normalized;
}

/**
 * Returns the visual extrusion height in meters, explicitly marking whether it came from
 * user configuration or a visual-only default slab (never presented as real physical data).
 */
export function resolveTableHeightInfo(table: Pick<SalonTableSpatialRecord, "heightM" | "shape">): {
  heightM: number;
  source: SpatialDimensionSource;
} {
  if (typeof table.heightM === "number" && Number.isFinite(table.heightM) && table.heightM > 0) {
    return { heightM: table.heightM, source: "user_configured" };
  }
  return { heightM: table.shape === "wide" ? 0.78 : 0.75, source: "visual_default" };
}

export interface SpatialOverlapIssue {
  key: string;
  floorLevel: number;
  col: number;
  row: number;
  tableIds: string[];
}

/**
 * Detects collisions where two or more tables occupy the exact same (floorLevel, col, row) slot.
 */
export function detectFloorPlanOverlaps(
  tables: Array<Pick<SalonTableSpatialRecord, "id" | "col" | "row" | "floorLevel">>,
): SpatialOverlapIssue[] {
  const buckets = new Map<string, { floorLevel: number; col: number; row: number; ids: string[] }>();
  for (const t of tables) {
    const floorLevel = Number.isFinite(t.floorLevel) ? Number(t.floorLevel) : 1;
    const key = `${floorLevel}:${t.col}:${t.row}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.ids.push(t.id);
    } else {
      buckets.set(key, { floorLevel, col: t.col, row: t.row, ids: [t.id] });
    }
  }
  const issues: SpatialOverlapIssue[] = [];
  for (const [key, b] of buckets.entries()) {
    if (b.ids.length > 1) {
      issues.push({
        key,
        floorLevel: b.floorLevel,
        col: b.col,
        row: b.row,
        tableIds: b.ids,
      });
    }
  }
  return issues;
}

/**
 * Shared Undo / Redo Command History State (shared across 2D, 2.5D and 3D views).
 */
export interface SpatialHistoryState<T> {
  past: T[];
  present: T;
  future: T[];
  maxEntries: number;
}

export function createSpatialHistory<T>(initial: T, maxEntries = 40): SpatialHistoryState<T> {
  return { past: [], present: initial, future: [], maxEntries };
}

export function pushSpatialHistory<T>(
  state: SpatialHistoryState<T>,
  next: T,
): SpatialHistoryState<T> {
  const past = [...state.past, state.present];
  const trimmed = past.length > state.maxEntries ? past.slice(past.length - state.maxEntries) : past;
  return {
    past: trimmed,
    present: next,
    future: [],
    maxEntries: state.maxEntries,
  };
}

export function undoSpatialHistory<T>(state: SpatialHistoryState<T>): SpatialHistoryState<T> {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
    maxEntries: state.maxEntries,
  };
}

export function redoSpatialHistory<T>(state: SpatialHistoryState<T>): SpatialHistoryState<T> {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
    maxEntries: state.maxEntries,
  };
}

/**
 * Builds GeoJSON polygon features enriched with `extrusionHeightM` & `baseHeightM`
 * for MapLibre GL native WebGL `fill-extrusion` layers (2.5D / 3D catchment rings & zones).
 * Inner rings are extruded slightly taller so concentric bands stay visually legible.
 */
export function buildCatchmentExtrusionFeatures(
  collection: { type: "FeatureCollection"; features: Array<{ type: "Feature"; properties?: Record<string, any>; geometry: any }> } | null | undefined,
  baseScaleM = 1,
) {
  if (!collection || !Array.isArray(collection.features)) {
    return { type: "FeatureCollection" as const, features: [] };
  }
  const safeScale = Number.isFinite(baseScaleM) && baseScaleM > 0 ? baseScaleM : 1;
  const features = collection.features.map((feat, idx) => {
    const props = feat.properties || {};
    const radiusKm = Number(props.radiusKm);
    let heightM = 45;
    if (Number.isFinite(radiusKm) && radiusKm > 0) {
      if (radiusKm <= 0.55) heightM = 180;
      else if (radiusKm <= 1.2) heightM = 110;
      else heightM = 55;
    } else {
      heightM = Math.max(30, 150 - idx * 35);
    }
    return {
      ...feat,
      properties: {
        ...props,
        extrusionHeightM: Math.round(heightM * safeScale),
        baseHeightM: 0,
      },
    };
  });
  return {
    type: "FeatureCollection" as const,
    features,
  };
}
