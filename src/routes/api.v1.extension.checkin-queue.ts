import { createFileRoute } from "@tanstack/react-router";
import {
  buildExtensionCorsHeaders,
  verifyExtensionBearerRequest,
} from "@/lib/extension-bearer-auth.server";
import { getServerClient } from "@/lib/supabase";
import { resolveAirlineCheckinInfo } from "@/lib/tourism/voucher-airline-checkin";

export const Route = createFileRoute("/api/v1/extension/checkin-queue")({
  server: {
    handlers: {
      OPTIONS: async ({ request }: { request: Request }) =>
        new Response(null, { status: 204, headers: buildExtensionCorsHeaders(request, "GET, OPTIONS") }),

      GET: async ({ request }: { request: Request }) => {
        const headers = buildExtensionCorsHeaders(request, "GET, OPTIONS");
        const auth = await verifyExtensionBearerRequest(request, "checkin_queue");
        if (!auth.ok) {
          return Response.json({ error: auth.error }, { status: auth.status, headers });
        }

        const todayIso = new Date().toISOString().slice(0, 10);
        const supabase = getServerClient();
        const { data: trips, error } = await supabase
          .from("tourism_trips")
          .select(
            "id, title, trip_number, travel_start_date, status, trip_confirmation_items(locator_code, item_type, provider_name, details)",
          )
          .eq("store_id", auth.storeId)
          .gte("travel_start_date", todayIso)
          .not("status", "in", "(cancelled,completed)")
          .order("travel_start_date", { ascending: true })
          .limit(30);

        if (error) {
          return Response.json({ error: "Falha ao carregar fila de check-in." }, { status: 500, headers });
        }

        const items = (trips ?? []).map((trip: any) => {
          const confs = Array.isArray(trip.trip_confirmation_items)
            ? trip.trip_confirmation_items
            : [];
          const airItem =
            confs.find((it: any) =>
              String(it?.item_type || "").toLowerCase().includes("flight") ||
              String(it?.item_type || "").toLowerCase().includes("aereo"),
            ) ||
            confs[0] ||
            null;
          const details = (airItem?.details || {}) as Record<string, any>;
          const airline = String(
            airItem?.provider_name || details.airline_name || details.airline_code || "",
          );
          const flightNumber = String(details.flight_number || "");
          return {
            tripId: trip.id,
            title: trip.title,
            locatorCode: airItem?.locator_code || trip.trip_number || null,
            departureDate: trip.travel_start_date,
            status: trip.status,
            checkin: resolveAirlineCheckinInfo(airline, flightNumber),
          };
        });

        return Response.json({ items }, { status: 200, headers });
      },
    },
  },
} as never);
