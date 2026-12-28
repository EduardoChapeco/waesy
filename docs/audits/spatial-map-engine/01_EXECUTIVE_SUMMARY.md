# 01 — Executive Summary

## Real Spatial Domains Identified

| Domain | Coordinate System | Engine / Renderer | Primary Files |
| :--- | :--- | :--- | :--- |
| Geographic / Cartographic GIS | `wgs84_geo` | `maplibre-gl ^6.14.0` (WebGL) | `src/components/mobility/maplibre-canvas.tsx`, `src/components/simlab/GeomarketingInteractiveMap.tsx`, `src/routes/_store.mapa.tsx`, `src/lib/map-styles.ts` |
| Venue / Gastronomy Floor Plan | `cartesian_grid_2d` + optional `cartesian_metric_3d` | Interactive CSS Grid (2D) + Isometric SVG (`projectIsometric3D` 2.5D/3D) | `src/components/reservations/floor-plan-editor-sheet.tsx`, `src/services/reservations.functions.ts`, `src/lib/spatial/spatial-core.ts` |
| Fleet & Group Bus Seating Map | `discrete_deck_matrix` | CSS Grid (2D) + Exploded Multi-Deck Isometric SVG (3D) | `src/components/tourism/groups/bus-seat-map-2d.tsx`, `src/lib/tourism/bus-seat-engine.ts`, `src/services/vehicle-layouts.functions.ts` |

## Explicit Non-Map Exclusions (Preserved Unmerged)

| File | Purpose | Reason Excluded |
| :--- | :--- | :--- |
| `studio-canvas.tsx` | Canva / graphic design studio | Graphic layout builder, not spatial map |
| `builder-canvas.tsx` | Omni-Builder page editor | Web page section builder |
| `signature-positioner-canvas.tsx` | PDF signature field placer | Document coordinate overlay |
| `proposal-canvas-renderer.tsx` / `VoucherCanvasRenderer.tsx` | Print/PDF renderers | Document renderers |

## Key Constraints Honored

- Zero new heavy 3D npm dependencies (only `maplibre-gl ^6.14.0` is installed; Cloudflare Worker bundle budget is `25 MB` raw).
- Zero breaking database migrations; existing `store_floor_plans` and `vehicle_layouts` JSONB rows remain 100% readable and writeable.
- Zero simplification or hiding of 2D workflows, RBAC masking, hold timers, or legacy shape strings (`rectangle` maps cleanly to `wide`).
- Physical metrics (`heightM`, `elevationM`) explicitly carry `dimensionSource: "user_configured" | "visual_default"` so visual-only extrusion thickness is never presented as physical truth.
