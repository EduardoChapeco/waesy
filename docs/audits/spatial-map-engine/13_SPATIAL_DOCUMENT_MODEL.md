# 13 — Canonical Spatial Document Model (Strategy B)

Strategy B keeps a **single domain document** per spatial feature and adds **optional dimensional extensions** without duplicating entities or breaking existing 2D records.

## Core Types (`src/lib/spatial/spatial-core.ts`)

- `SpatialViewMode`: `"2d" | "2.5d" | "3d"`
- `SpatialDimensionSource`: `"user_configured" | "visual_default"`
- `Spatial3DExtension`: optional `elevationM`, `heightM`, `widthM`, `depthM`, `rotationDeg`, `floorLevel`, `zone`, `materialTone`, `dimensionSource`
- `MAP_CAMERA_PRESETS`: `2d` (`pitch 0, bearing 0`), `2.5d` (`pitch 40, bearing -12`), `3d` (`pitch 58, bearing -24`)
- `SpatialHistoryState<T>`: shared immutable undo/redo command stack (`createSpatialHistory`, `pushSpatialHistory`, `undoSpatialHistory`, `redoSpatialHistory`, default `maxEntries = 40`)
- `detectFloorPlanOverlaps`: flags collisions sharing `(floorLevel, col, row)`
- `resolveTableHeightInfo`: returns real `user_configured` height or marks `visual_default` (`0.75m` / `0.78m` for `wide`)

## Zod Persistence Contract (`src/services/reservations.functions.ts`)

`salonTableSchema` validates core fields (`id`, `label`, `seats`, `col`, `row`, `shape` with `rectangle -> wide` preprocess), validates optional 3D bounds (`elevationM` `0..50`, `heightM` `0.2..10`, `widthM`/`depthM` `0.3..20`, `rotationDeg` `0..360`, `floorLevel` `0..30`, `zone` max 60 chars, `materialTone` enum), and applies `.passthrough()` to preserve unrecognized historical keys.
