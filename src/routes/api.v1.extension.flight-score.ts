import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  buildExtensionCorsHeaders,
  verifyExtensionBearerRequest,
} from "@/lib/extension-bearer-auth.server";
import { rankFlights, type TravelerProfilePreset } from "@/lib/tourism/flight-scorer";

const ScoreBodySchema = z.object({
  profile: z.enum(["balanced", "budget", "executive", "family", "senior"]).optional(),
  avoidHubs: z.array(z.string().length(3)).max(20).optional(),
  requireCheckedBag: z.boolean().optional(),
  preferDirect: z.boolean().optional(),
  options: z
    .array(
      z.object({
        id: z.string().min(1).max(120),
        priceCents: z.number().min(0),
        totalDurationMinutes: z.number().min(1),
        stopsCount: z.number().int().min(0).max(10),
        connectionAirports: z.array(z.string().max(5)).max(10).optional(),
        minLayoverMinutes: z.number().nullable().optional(),
        departureHour: z.number().int().min(0).max(23).nullable().optional(),
        arrivalHour: z.number().int().min(0).max(23).nullable().optional(),
        checkedBagIncluded: z.boolean().optional(),
        carryOnIncluded: z.boolean().optional(),
        refundable: z.boolean().optional(),
        policyCompliant: z.boolean().optional(),
        airlineCode: z.string().max(8).optional(),
      }),
    )
    .max(100),
});

export const Route = createFileRoute("/api/v1/extension/flight-score")({
  server: {
    handlers: {
      OPTIONS: async ({ request }: { request: Request }) =>
        new Response(null, { status: 204, headers: buildExtensionCorsHeaders(request, "POST, OPTIONS") }),

      POST: async ({ request }: { request: Request }) => {
        const headers = buildExtensionCorsHeaders(request, "POST, OPTIONS");
        const auth = await verifyExtensionBearerRequest(request, "flight_scorer");
        if (!auth.ok) {
          return Response.json({ error: auth.error }, { status: auth.status, headers });
        }

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ error: "Payload JSON inválido." }, { status: 400, headers });
        }

        const parsed = ScoreBodySchema.safeParse(body);
        if (!parsed.success) {
          return Response.json({ error: "Parâmetros inválidos para Flight Scorer." }, { status: 400, headers });
        }

        const ranked = rankFlights(parsed.data.options, {
          profile: (parsed.data.profile ?? "balanced") as TravelerProfilePreset,
          avoidHubs: parsed.data.avoidHubs,
          requireCheckedBag: parsed.data.requireCheckedBag,
          preferDirect: parsed.data.preferDirect,
        });

        return Response.json({ ranked }, { status: 200, headers });
      },
    },
  },
} as never);
