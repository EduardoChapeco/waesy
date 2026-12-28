# 05 — Database Schema Audit (Spatial Domains)

## Tables Inspected

| Table | Domain | Migration / Source | Strategy B Notes |
| :--- | :--- | :--- | :--- |
| `store_floor_plans` | Floor Plan | `20260902280000_store_floor_plans.sql` | RLS enabled (`SELECT true`, `ALL is_store_staff(store_id)`). JSONB `tables` extended via Zod `.passthrough()` with optional 3D keys (`elevationM`, `heightM`, `widthM`, `depthM`, `rotationDeg`, `floorLevel`, `zone`, `materialTone`). Zero migration required. |
| `vehicle_layouts` | Bus Seating | `20260902200000_vehicle_layouts_and_seat_maps.sql` | Discrete `(deck, r, c)` matrix reused directly by optional 3D exploded multi-deck view. |
| `bus_layouts`, `trip_bus_layouts`, `group_tour_seat_reservations`, `trip_seat_reservations`, `travel_seat_blocks` | Bus Seating & Holds | Tourism schema | Preserved unchanged; same reservation/hold/RBAC masking feeds 2D and 3D views. |
| `store_locations`, `user_addresses`, `airports_global`, `ck_airports`, `viability_poi_catalog`, `viability_geo_cache`, `market_viability_studies`, `store_viability_studies`, `sales_routes`, `sales_route_stops`, `carona_waypoints`, `carona_stop_points`, `pudo_partner_locations`, `shipping_zones` | GIS | Existing schema | WGS84 coordinates unchanged; 2.5D/3D camera pitch/bearing and catchment extrusions are derived purely in client rendering layer. |

## Backward Compatibility Guarantees

- No duplicate 3D tables created.
- Unknown custom JSONB keys in `store_floor_plans.tables` are preserved via `.passthrough()` and object spread in `normalizeSalonTable`.
- Legacy `shape: "rectangle"` is normalized safely to `"wide"`.
