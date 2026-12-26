/**
 * email-tracking.functions.ts — BFF for Invisible 1x1 Email Open Tracking Pixel.
 * Zero UI imports; strictly multi-tenant via assertStoreAccess.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity } from "@/lib/server-access";

const EntityTypeSchema = z.enum([
  "proposal",
  "invoice",
  "contract",
  "ticket",
  "crm_lead",
  "corporate_email",
  "general",
]);

function generateSecureTrackingToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const ALLOWED_TRACKING_ORIGINS = new Set([
  "https://usewaesy.pages.dev",
  "https://waesy.com.br",
  "https://www.waesy.com.br",
]);

function resolveSafeTrackingOrigin(candidate?: string): string {
  const fallback =
    (typeof process !== "undefined" && process.env?.PUBLIC_APP_URL) ||
    "https://usewaesy.pages.dev";
  if (!candidate) return fallback.replace(/\/+$/, "");
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "https:" && ALLOWED_TRACKING_ORIGINS.has(parsed.origin)) {
      return parsed.origin;
    }
  } catch {
    // fallback below
  }
  return fallback.replace(/\/+$/, "");
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function buildEmailTrackingPixelTag(baseOrigin: string, trackingToken: string): string {
  const cleanOrigin = resolveSafeTrackingOrigin(baseOrigin);
  const safeToken = encodeURIComponent(trackingToken);
  const safeSrc = escapeHtmlAttr(`${cleanOrigin}/api/t/e/${safeToken}.gif`);
  return `<img src="${safeSrc}" width="1" height="1" alt="" style="display:none;border:0;width:1px;height:1px;overflow:hidden;" />`;
}

export const createEmailTrackingToken = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      entityType: EntityTypeSchema,
      entityId: z.string().uuid().optional().nullable(),
      recipientEmail: z.string().email().max(255),
      subject: z.string().max(300).optional().nullable(),
      baseOrigin: z.string().url().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.storeId);
    const targetStoreId = identity.store_id;
    if (!targetStoreId) {
      throw new Error("Contexto de loja obrigatório para rastreamento de e-mail.");
    }

    const supabase = getServerClient();
    const trackingToken = generateSecureTrackingToken();

    const { data: row, error } = await supabase
      .from("email_tracking_logs")
      .insert({
        store_id: targetStoreId,
        entity_type: data.entityType,
        entity_id: data.entityId ?? null,
        recipient_email: data.recipientEmail.trim().toLowerCase(),
        subject: data.subject?.trim() ?? null,
        tracking_token: trackingToken,
        created_by: identity.id,
      })
      .select("id, tracking_token, entity_type, entity_id, recipient_email, created_at")
      .single();

    if (error) {
      throw new Error(`Falha ao criar rastreamento de e-mail: ${error.message}`);
    }

    const origin = resolveSafeTrackingOrigin(data.baseOrigin);
    return {
      ...row,
      pixelUrl: `${origin}/api/t/e/${trackingToken}.gif`,
      pixelHtmlTag: buildEmailTrackingPixelTag(origin, trackingToken),
    };
  });

export const getEmailTrackingStatus = createServerFn({ method: "GET" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      entityType: EntityTypeSchema,
      entityId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, undefined, data.storeId);
    const targetStoreId = identity.store_id;
    if (!targetStoreId) {
      throw new Error("Contexto de loja obrigatório para consultar leitura de e-mail.");
    }

    const supabase = getServerClient();
    const { data: rows, error } = await supabase
      .from("email_tracking_logs")
      .select(
        "id, recipient_email, subject, first_opened_at, last_opened_at, open_count, is_proxy_prefetch_suspected, created_at",
      )
      .eq("store_id", targetStoreId)
      .eq("entity_type", data.entityType)
      .eq("entity_id", data.entityId)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) {
      throw new Error(`Falha ao consultar leitura de e-mail: ${error.message}`);
    }

    const list = rows ?? [];
    const totalOpens = list.reduce((acc, r) => acc + Number(r.open_count || 0), 0);
    const latestOpened = list.find((r) => Number(r.open_count || 0) > 0) ?? null;

    return {
      logs: list,
      hasOpened: totalOpens > 0,
      totalOpens,
      lastOpenedAt: latestOpened?.last_opened_at ?? null,
      proxySuspected: Boolean(latestOpened?.is_proxy_prefetch_suspected),
    };
  });
