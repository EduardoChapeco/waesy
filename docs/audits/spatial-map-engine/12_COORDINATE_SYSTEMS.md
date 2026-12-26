# 12 — Coordinate Systems & Transforms

All pure math lives in [spatial-core.ts](file:///c:/Users/aline/.gemini/antigravity/scratch/waesy/src/lib/spatial/spatial-core.ts) and is unit-tested by [spatial-core.test.ts](file:///c:/Users/aline/.gemini/antigravity/scratch/waesy/src/lib/spatial/spatial-core.test.ts).

| System ID | Axes & Units | Origin | Primary Transforms |
| :--- | :--- | :--- | :--- |
| `wgs84_geo` | `[lng, lat]` decimal degrees (MapLibre convention) | Equator / Prime Meridian | `applyMapCameraMode(map, mode)` adjusts `pitch`/`bearing` without mutating coordinates. `buildCatchmentExtrusionFeatures` computes visual heights in meters for `fill-extrusion`. |
| `cartesian_grid_2d` | 1-based discrete `(col, row)` cell indices | Top-left `(1, 1)` | `gridToWorld2D(point, cellSize)` <-> `world2DToGrid(point, cellSize, maxCols, maxRows)`. |
| `cartesian_metric_3d` | `(x, y)` horizontal plane, `z` vertical up (meters for user-configured `heightM`/`elevationM`) | Grid center after centering | `projectIsometric3D(point, params)` (yaw around Z, tilt by pitch) <-> `unprojectToHorizontalPlane(sx, sy, planeZ, params)` for ray-free ground picking. |
| `discrete_deck_matrix` | `(deck, r, c)` 0-based grid per deck | Front-left `(r=0, c=0)` | Exploded deck spacing along vertical `z` axis in 3D SVG perspective (`deckSpacingZ = 3.8`). |
