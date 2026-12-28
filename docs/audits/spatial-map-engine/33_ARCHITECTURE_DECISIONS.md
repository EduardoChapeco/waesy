# 33 — Architecture Decisions (Spatial Map Engine)

## ADR-SP-01: Strategy B (Shared Domain Model + Optional Dimensional Extensions)

- **Decision:** Keep a single canonical domain record per entity (`store_floor_plans.tables[]`, `vehicle_layouts.seat_map[]`, WGS84 GeoJSON) and attach optional dimensional extensions (`heightM`, `elevationM`, `rotationDeg`, `floorLevel`, `zone`, `materialTone`).
- **Alternatives Rejected:**
  - Installing `three` / `@react-three/fiber` / `babylonjs` / `cesium`: rejected because Cloudflare Worker raw bundle is `24.93 MB / 25.00 MB` and existing MapLibre GL v6.14.0 WebGL already provides native `pitch`, `bearing`, and `fill-extrusion` for GIS maps while pure orthographic projection handles floor plans and multi-deck bus layouts with zero bundle bloat.
  - Duplicating 3D tables or separate editors: rejected per zero-duplication mandate.
- **Consequences:** Zero new dependencies, zero breaking migrations, full backward compatibility with legacy 2D data, explicit `dimensionSource` honesty.
