import { getServerClient } from "@/lib/supabase";
import { isPlatformAdminIdentity, type ServerIdentity } from "@/lib/identity-core";
import { createServerFn } from "@tanstack/react-start";
import { getServerIdentity, assertStoreAccess, MANAGER_ROLES } from "@/lib/server-access";
import { z } from "zod";

export interface LogAuditOptions {
  description?: string;
  route?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

function buildDescriptiveAuditMessage(
  action: string,
  entityType: string,
  entityId: string | null,
  payloadSnapshot: any,
): string {
  const act = String(action || "").toUpperCase();
  const ent = String(entityType || "registro").replace(/_/g, " ");
  const title =
    payloadSnapshot?.title ||
    payloadSnapshot?.name ||
    payloadSnapshot?.slug ||
    payloadSnapshot?.quote_number ||
    payloadSnapshot?.client_name ||
    "";
  const targetLabel = title ? `"${String(title).slice(0, 80)}"` : entityId ? `#${entityId.slice(0, 8)}` : "";

  if (act.includes("PUBLISH")) return `Publicou ${ent} ${targetLabel}`.trim();
  if (act.includes("CREATE") || act === "INSERT") return `Criou ${ent} ${targetLabel}`.trim();
  if (act.includes("DELETE") || act.includes("ARCHIVE")) return `Removeu/arquivou ${ent} ${targetLabel}`.trim();
  if (act.includes("UPDATE") || act.includes("SAVE")) return `Atualizou ${ent} ${targetLabel}`.trim();
  return `Executou ${action} em ${ent} ${targetLabel}`.trim();
}

/**
 * Logs an immutable audit action into the `audit_logs` table with full IP, user, device and descriptive telemetry.
 * Used for builders, documents, classifieds, financial, HR, and RMA operations.
 */
export async function logAuditAction(
  identity: ServerIdentity,
  action: string,
  entityType: string,
  entityId: string | null = null,
  payloadSnapshot: any = {},
  options?: LogAuditOptions,
) {
  if (!identity.id) return;
  const isPlatformAdmin =
    isPlatformAdminIdentity(identity) ||
    String(identity.role || "").toLowerCase() === "super_admin";
  if (!identity.store_id && !isPlatformAdmin) return;

  const supabase = getServerClient();

  let ipAddress = options?.ipAddress || null;
  let userAgent = options?.userAgent || null;
  let deviceName: string | null = null;
  let geoCity: string | null = null;

  try {
    const { getRequestHeader } = await import("@tanstack/start-server-core");
    const { captureRequestTelemetry } = await import("@/lib/network-telemetry.server");
    const h = new Headers();
    const headerKeys = [
      "cf-connecting-ip",
      "true-client-ip",
      "x-real-ip",
      "x-forwarded-for",
      "x-client-ip",
      "user-agent",
      "cf-ipcity",
      "cf-region",
      "cf-ipcountry",
      "cf-iptype",
    ];
    for (const k of headerKeys) {
      const val = getRequestHeader(k);
      if (val) h.set(k, val);
    }
    if ([...h.keys()].length > 0) {
      const telemetry = captureRequestTelemetry({ headers: h } as unknown as Request);
      if (!ipAddress) ipAddress = telemetry.ip;
      if (!userAgent) userAgent = telemetry.userAgent;
      deviceName = telemetry.deviceName;
      geoCity = telemetry.geo?.city && telemetry.geo.state
        ? `${telemetry.geo.city}, ${telemetry.geo.state}`
        : telemetry.geo?.city || null;
    }
  } catch {
    // Execução fora de contexto HTTP (ex: worker/teste unitário): prossegue sem bloquear
  }

  const description =
    options?.description?.trim() ||
    buildDescriptiveAuditMessage(action, entityType, entityId, payloadSnapshot);

  const actorName =
    (identity as any)?.full_name ||
    (identity as any)?.name ||
    (identity as any)?.email ||
    null;

  await supabase.from("audit_logs").insert({
    store_id: identity.store_id,
    user_id: identity.id,
    action,
    entity_type: entityType,
    entity_id: entityId,
    payload_snapshot: payloadSnapshot,
    ip_address: ipAddress,
    user_agent: userAgent,
    device_name: deviceName,
    geo_city: geoCity,
    actor_name: actorName,
    actor_role: identity.role || null,
    description,
    route: options?.route || null,
  });
}

/**
 * Gets audit logs for admins - testable handler
 */
export async function _getAuditLog() {
 const supabase = getServerClient();
 const identity = await getServerIdentity();
 assertStoreAccess(identity, MANAGER_ROLES);

 const { data: logs, error } = await supabase
 .from("audit_logs")
 .select("*")
 .eq("store_id", identity.store_id)
 .order("created_at", { ascending: false })
 .limit(100);

 if (error) {
  throw new Error(`Falha ao carregar registro de auditoria: ${error.message}`);
 }

 const rows = logs || [];
 const userIds = Array.from(new Set(rows.map((l: any) => l.user_id).filter(Boolean)));
 const profileMap = new Map<string, string | null>();
 if (userIds.length > 0) {
  const { data: profiles } = await supabase
   .from("profiles")
   .select("id, full_name")
   .in("id", userIds);
  for (const p of profiles || []) {
   profileMap.set(p.id, p.full_name ?? null);
  }
 }

 return rows.map((l: any) => ({
  ...l,
  profiles: l.user_id && profileMap.has(l.user_id) ? { full_name: profileMap.get(l.user_id) } : null,
 }));
}

/**
 * Gets audit logs for admins - server function wrapper
 */
export const getAuditLog = createServerFn({ method: "GET" }).handler(() => _getAuditLog());
