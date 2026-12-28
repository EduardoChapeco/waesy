import { describe, expect, it } from "vitest";
import {
  buildCatchmentExtrusionFeatures,
  createSpatialHistory,
  detectFloorPlanOverlaps,
  gridToWorld2D,
  MAP_CAMERA_PRESETS,
  normalizeSalonTable,
  projectIsometric3D,
  pushSpatialHistory,
  redoSpatialHistory,
  resolveTableHeightInfo,
  undoSpatialHistory,
  unprojectToHorizontalPlane,
  world2DToGrid,
} from "./spatial-core";

describe("spatial-core math, 2D/3D parity & command history", () => {
  it("inverts gridToWorld2D and world2DToGrid losslessly", () => {
    for (let col = 1; col <= 8; col++) {
      for (let row = 1; row <= 6; row++) {
        const w = gridToWorld2D({ col, row }, 1.5);
        expect(world2DToGrid(w, 1.5, 12, 12)).toEqual({ col, row });
      }
    }
    expect(world2DToGrid({ x: -10, y: 99 }, 1, 4, 3)).toEqual({ col: 1, row: 3 });
  });

  it("inverts projectIsometric3D back to horizontal plane z=planeZ accurately", () => {
    const params = { yawDeg: 35, pitchDeg: 38, scale: 42, originX: 300, originY: 220 };
    const samples = [
      { x: 0, y: 0, z: 0 },
      { x: 2.5, y: -1.75, z: 0.75 },
      { x: -3.2, y: 4.1, z: 1.5 },
    ];
    for (const p of samples) {
      const projected = projectIsometric3D(p, params);
      const recovered = unprojectToHorizontalPlane(projected.x, projected.y, p.z, params);
      expect(recovered).not.toBeNull();
      expect(recovered!.x).toBeCloseTo(p.x, 6);
      expect(recovered!.y).toBeCloseTo(p.y, 6);
    }
  });

  it("preserves exact top-down orientation at pitch=90deg (2D mode)", () => {
    const p1 = projectIsometric3D({ x: 10, y: 20, z: 0 }, { yawDeg: 0, pitchDeg: 90, scale: 1, originX: 0, originY: 0 });
    const p2 = projectIsometric3D({ x: 10, y: 20, z: 5 }, { yawDeg: 0, pitchDeg: 90, scale: 1, originX: 0, originY: 0 });
    expect(p1.x).toBeCloseTo(10, 6);
    expect(p1.y).toBeCloseTo(20, 6);
    expect(p2.x).toBeCloseTo(p1.x, 6);
    expect(p2.y).toBeCloseTo(p1.y, 6);
    expect(p2.depth).toBeGreaterThan(p1.depth);
  });

  it("normalizes legacy salon tables without losing custom keys or 3D fields", () => {
    const legacy = normalizeSalonTable({
      id: "m3",
      label: "Mesa 03",
      seats: 6,
      col: 3,
      row: 1,
      shape: "rectangle",
      customTag: "vip-window",
    });
    expect(legacy.shape).toBe("wide");
    expect(legacy.customTag).toBe("vip-window");
    expect(resolveTableHeightInfo(legacy).source).toBe("visual_default");

    const extended = normalizeSalonTable({
      id: "m4",
      label: "Balcão",
      seats: 4,
      col: 2,
      row: 2,
      shape: "wide",
      heightM: 1.1,
      elevationM: 0.2,
      rotationDeg: 450,
      floorLevel: 2,
      zone: "Mezanino",
    });
    expect(extended.heightM).toBe(1.1);
    expect(extended.elevationM).toBe(0.2);
    expect(extended.rotationDeg).toBe(90);
    expect(extended.floorLevel).toBe(2);
    expect(extended.zone).toBe("Mezanino");
    expect(resolveTableHeightInfo(extended)).toEqual({ heightM: 1.1, source: "user_configured" });
  });

  it("detects floor plan slot overlaps scoped per floorLevel", () => {
    const overlaps = detectFloorPlanOverlaps([
      { id: "t1", col: 1, row: 1, floorLevel: 1 },
      { id: "t2", col: 1, row: 1, floorLevel: 1 },
      { id: "t3", col: 1, row: 1, floorLevel: 2 },
    ]);
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0].tableIds).toEqual(["t1", "t2"]);
  });

  it("supports shared undo/redo history across 2D/3D edits", () => {
    let h = createSpatialHistory(["t1"]);
    h = pushSpatialHistory(h, ["t1", "t2"]);
    h = pushSpatialHistory(h, ["t1", "t2", "t3"]);
    expect(h.present).toEqual(["t1", "t2", "t3"]);
    h = undoSpatialHistory(h);
    expect(h.present).toEqual(["t1", "t2"]);
    h = redoSpatialHistory(h);
    expect(h.present).toEqual(["t1", "t2", "t3"]);
  });

  it("builds tiered MapLibre fill-extrusion heights and defines valid camera presets", () => {
    expect(MAP_CAMERA_PRESETS["2d"].pitchDeg).toBe(0);
    expect(MAP_CAMERA_PRESETS["2.5d"].pitchDeg).toBeGreaterThan(0);
    expect(MAP_CAMERA_PRESETS["3d"].pitchDeg).toBeGreaterThan(MAP_CAMERA_PRESETS["2.5d"].pitchDeg);

    const extruded = buildCatchmentExtrusionFeatures({
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: { radiusKm: 0.5 }, geometry: { type: "Polygon", coordinates: [] } },
        { type: "Feature", properties: { radiusKm: 1.0 }, geometry: { type: "Polygon", coordinates: [] } },
        { type: "Feature", properties: { radiusKm: 2.0 }, geometry: { type: "Polygon", coordinates: [] } },
      ],
    });
    expect(extruded.features[0].properties.extrusionHeightM).toBeGreaterThan(
      extruded.features[1].properties.extrusionHeightM,
    );
    expect(extruded.features[1].properties.extrusionHeightM).toBeGreaterThan(
      extruded.features[2].properties.extrusionHeightM,
    );
  });
});
