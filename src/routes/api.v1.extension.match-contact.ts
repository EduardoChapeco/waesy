import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  buildExtensionCorsHeaders,
  verifyExtensionBearerRequest,
} from "@/lib/extension-bearer-auth.server";
import { getServerClient } from "@/lib/supabase";

const MatchBodySchema = z.object({
  phone: z.string().max(40).optional().nullable(),
  email: z.string().max(255).optional().nullable(),
  channel: z
    .enum(["whatsapp_web", "gmail", "airline_checkin", "infotravel"])
    .default("whatsapp_web"),
});

export const Route = createFileRoute("/api/v1/extension/match-contact")({
  server: {
    handlers: {
      OPTIONS: async ({ request }: { request: Request }) =>
        new Response(null, { status: 204, headers: buildExtensionCorsHeaders(request, "POST, OPTIONS") }),

      POST: async ({ request }: { request: Request }) => {
        const headers = buildExtensionCorsHeaders(request, "POST, OPTIONS");
        const auth = await verifyExtensionBearerRequest(request, "match_contact");
        if (!auth.ok) {
          return Response.json({ error: auth.error }, { status: auth.status, headers });
        }

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ error: "Payload JSON inválido." }, { status: 400, headers });
        }

        const parsed = MatchBodySchema.safeParse(body);
        if (!parsed.success) {
          return Response.json({ error: "Parâmetros inválidos." }, { status: 400, headers });
        }

        const digits = (parsed.data.phone || "").replace(/\D/g, "");
        const cleanEmail = (parsed.data.email || "").trim().toLowerCase();
        if (!digits && !cleanEmail) {
          return Response.json(
            { matched: false, isNewLead: true, customer: null },
            { status: 200, headers },
          );
        }

        const supabase = getServerClient();
        let customer: Record<string, any> | null = null;

        if (cleanEmail) {
          const escaped = cleanEmail.replace(/[\\%_]/g, "\\$&");
          const { data } = await supabase
            .from("customers_crm")
            .select("id, full_name, email, phone, status, total_spent_cents")
            .eq("store_id", auth.storeId)
            .ilike("email", escaped)
            .limit(1)
            .maybeSingle();
          customer = data ?? null;
        }

        if (!customer && digits.length >= 8) {
          const suffix = digits.slice(-8);
          const { data } = await supabase
            .from("customers_crm")
            .select("id, full_name, email, phone, status, total_spent_cents")
            .eq("store_id", auth.storeId)
            .ilike("phone", `%${suffix}%`)
            .limit(1)
            .maybeSingle();
          customer = data ?? null;
        }

        await supabase.from("extension_sync_events").insert({
          store_id: auth.storeId,
          profile_id: auth.profileId,
          channel: parsed.data.channel,
          external_ref: cleanEmail || digits,
          matched_customer_id: customer?.id ?? null,
          summary: customer ? `Match: ${customer.full_name}` : "Novo contato não cadastrado",
        });

        return Response.json(
          { matched: Boolean(customer), isNewLead: !customer, customer },
          { status: 200, headers },
        );
      },
    },
  },
} as never);
