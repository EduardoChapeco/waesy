/**
 * extension-copilot.functions.ts — BFF for Waesy Copilot Chrome Extension (Sidepanel MV3).
 *
 * Security:
 * - Issues short-lived scoped session tokens stored as SHA-256 hashes (never exposes refresh tokens).
 * - Multi-tenant isolated via store_id from verified token or assertStoreAccess.
 * - Reuses `resolveAirlineCheckinInfo` and deterministic `rankFlights`.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity, MANAGER_ROLES } from "@/lib/server-access";
import { resolveAirlineCheckinInfo } from "@/lib/tourism/voucher-airline-checkin";
import { rankFlights, type TravelerProfilePreset } from "@/lib/tourism/flight-scorer";

async function sha256Hex(raw: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function generateScopedToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `wext_${hex}`;
}

export const issueExtensionSessionToken = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      deviceLabel: z.string().max(120).optional(),
      ttlHours: z.number().int().min(1).max(720).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.storeId);
    const targetStoreId = identity.store_id;
    if (!targetStoreId) {
      throw new Error("Contexto de loja obrigatório para emitir token da extensão.");
    }

    const rawToken = generateScopedToken();
    const tokenHash = await sha256Hex(rawToken);
    const ttlHours = data.ttlHours ?? 24;
    const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000).toISOString();

    const supabase = getServerClient();
    const { data: row, error } = await supabase
      .from("extension_session_tokens")
      .insert({
        store_id: targetStoreId,
        profile_id: identity.id,
        token_hash: tokenHash,
        token_prefix: rawToken.slice(0, 12),
        device_label: data.deviceLabel?.trim() || "Chrome Sidepanel",
        expires_at: expiresAt,
      })
      .select("id, store_id, token_prefix, scopes, expires_at")
      .single();

    if (error) {
      throw new Error(`Falha ao emitir token da extensão: ${error.message}`);
    }

    return {
      scopedToken: rawToken,
      storeId: row.store_id,
      tokenId: row.id,
      scopes: row.scopes,
      expiresAt: row.expires_at,
    };
  });

export const revokeExtensionSessionToken = createServerFn({ method: "POST" })
  .validator(z.object({ tokenId: z.string().uuid(), storeId: z.string().uuid().optional() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.storeId);
    const targetStoreId = identity.store_id;
    if (!targetStoreId) {
      throw new Error("Contexto de loja obrigatório para revogar token da extensão.");
    }

    const supabase = getServerClient();
    const isManager = MANAGER_ROLES.includes(String(identity.role || "").toLowerCase() as any);
    let q = supabase
      .from("extension_session_tokens")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", data.tokenId)
      .eq("store_id", targetStoreId)
      .is("revoked_at", null);
    if (!isManager) {
      q = q.eq("profile_id", identity.id);
    }
    const { data: revokedRow, error } = await q.select("id").maybeSingle();

    if (error) {
      throw new Error(`Falha ao revogar token da extensão: ${error.message}`);
    }
    return { revoked: Boolean(revokedRow) };
  });

export const matchExtensionContact = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      phone: z.string().max(40).optional().nullable(),
      email: z.string().max(255).optional().nullable(),
      channel: z.enum(["whatsapp_web", "gmail", "airline_checkin", "infotravel"]).default("whatsapp_web"),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.storeId);
    const targetStoreId = identity.store_id;
    if (!targetStoreId) {
      throw new Error("Contexto de loja obrigatório para busca de contato.");
    }

    const digits = (data.phone || "").replace(/\D/g, "");
    const cleanEmail = (data.email || "").trim().toLowerCase();
    if (!digits && !cleanEmail) {
      return { matched: false, isNewLead: true, customer: null, lead: null };
    }

    const supabase = getServerClient();
    let customer: Record<string, any> | null = null;

    if (cleanEmail) {
      const escapedEmail = cleanEmail.replace(/[\\%_]/g, "\\$&");
      const { data: found } = await supabase
        .from("customers_crm")
        .select("id, full_name, email, phone, status, total_spent_cents, notes")
        .eq("store_id", targetStoreId)
        .ilike("email", escapedEmail)
        .limit(1)
        .maybeSingle();
      customer = found ?? null;
    }

    if (!customer && digits.length >= 8) {
      const suffix = digits.slice(-8);
      const { data: found } = await supabase
        .from("customers_crm")
        .select("id, full_name, email, phone, status, total_spent_cents, notes")
        .eq("store_id", targetStoreId)
        .ilike("phone", `%${suffix}%`)
        .limit(1)
        .maybeSingle();
      customer = found ?? null;
    }

    await supabase.from("extension_sync_events").insert({
      store_id: targetStoreId,
      profile_id: identity.id,
      channel: data.channel,
      external_ref: cleanEmail || digits,
      matched_customer_id: customer?.id ?? null,
      summary: customer ? `Match encontrado: ${customer.full_name}` : "Novo contato não cadastrado",
    });

    return {
      matched: Boolean(customer),
      isNewLead: !customer,
      customer,
    };
  });

export const getExtensionCheckinQueue = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid().optional() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.storeId);
    const targetStoreId = identity.store_id;
    if (!targetStoreId) {
      throw new Error("Contexto de loja obrigatório para fila de check-in.");
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const supabase = getServerClient();
    const { data: trips, error } = await supabase
      .from("tourism_trips")
      .select("id, title, trip_number, travel_start_date, status, trip_confirmation_items(locator_code, item_type, provider_name, details)")
      .eq("store_id", targetStoreId)
      .gte("travel_start_date", todayIso)
      .not("status", "in", "(cancelled,completed)")
      .order("travel_start_date", { ascending: true })
      .limit(30);

    if (error) {
      throw new Error(`Falha ao carregar fila de check-in: ${error.message}`);
    }

    return (trips ?? []).map((trip: any) => {
      const items = Array.isArray(trip.trip_confirmation_items)
        ? trip.trip_confirmation_items
        : [];
      const airItem =
        items.find((it: any) => String(it?.item_type || "").toLowerCase().includes("flight") || String(it?.item_type || "").toLowerCase().includes("aereo")) ||
        items[0] ||
        null;
      const details = (airItem?.details || {}) as Record<string, any>;
      const airline = String(airItem?.provider_name || details.airline_name || details.airline_code || "");
      const flightNumber = String(details.flight_number || "");
      const checkinInfo = resolveAirlineCheckinInfo(airline, flightNumber);
      return {
        tripId: trip.id,
        title: trip.title,
        locatorCode: airItem?.locator_code || trip.trip_number || null,
        departureDate: trip.travel_start_date,
        status: trip.status,
        checkin: checkinInfo,
      };
    });
  });

export const scoreFlightsForExtension = createServerFn({ method: "POST" })
  .validator(
    z.object({
      profile: z.enum(["balanced", "budget", "executive", "family", "senior"]).optional(),
      avoidHubs: z.array(z.string().length(3)).optional(),
      requireCheckedBag: z.boolean().optional(),
      preferDirect: z.boolean().optional(),
      options: z
        .array(
          z.object({
            id: z.string().min(1),
            priceCents: z.number().min(0),
            totalDurationMinutes: z.number().min(1),
            stopsCount: z.number().int().min(0),
            connectionAirports: z.array(z.string()).optional(),
            minLayoverMinutes: z.number().nullable().optional(),
            departureHour: z.number().int().min(0).max(23).nullable().optional(),
            arrivalHour: z.number().int().min(0).max(23).nullable().optional(),
            checkedBagIncluded: z.boolean().optional(),
            carryOnIncluded: z.boolean().optional(),
            refundable: z.boolean().optional(),
            policyCompliant: z.boolean().optional(),
            airlineCode: z.string().optional(),
          }),
        )
        .max(100),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, identity.store_id);

    return rankFlights(data.options, {
      profile: (data.profile ?? "balanced") as TravelerProfilePreset,
      avoidHubs: data.avoidHubs,
      requireCheckedBag: data.requireCheckedBag,
      preferDirect: data.preferDirect,
    });
  });
