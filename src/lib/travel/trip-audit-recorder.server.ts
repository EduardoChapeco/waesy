import { randomUUID } from "node:crypto";
import {
  appendTripVersionEntry,
  computeTripStructureDiff,
  type TripAuditSource,
  type TripDiffChange,
} from "./trip-version-telemetry";

export interface RecordTripAuditParams {
  supabase: any;
  tripId: string;
  storeId: string;
  actorId?: string | null;
  actorName?: string | null;
  source: TripAuditSource;
  summary: string;
  beforeSnapshot?: Record<string, any> | null;
  afterSnapshot?: Record<string, any> | null;
  explicitChanges?: TripDiffChange[];
  metadata?: Record<string, unknown>;
}

/**
 * Grava histórico granular de versão em `tourism_trips.portal_content.version_history`
 * e replica telemetria em `audit_logs` para observabilidade administrativa.
 */
export async function recordTripVersionAndTelemetry({
  supabase,
  tripId,
  storeId,
  actorId = null,
  actorName = "Equipe",
  source,
  summary,
  beforeSnapshot,
  afterSnapshot,
  explicitChanges,
  metadata,
}: RecordTripAuditParams): Promise<void> {
  try {
    const computedChanges =
      explicitChanges && explicitChanges.length > 0
        ? explicitChanges
        : computeTripStructureDiff(beforeSnapshot, afterSnapshot);

    const { data: currentTrip } = await supabase
      .from("tourism_trips")
      .select("portal_content")
      .eq("id", tripId)
      .eq("store_id", storeId)
      .maybeSingle();

    const nextPortalContent = appendTripVersionEntry(currentTrip?.portal_content, {
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      actor_id: actorId,
      actor_name: actorName || "Equipe",
      source,
      summary,
      changes: computedChanges,
      metadata,
    });

    await supabase
      .from("tourism_trips")
      .update({
        portal_content: nextPortalContent,
        updated_at: new Date().toISOString(),
      })
      .eq("id", tripId)
      .eq("store_id", storeId);

    // Telemetria centralizada para administradores (best-effort, sem depender de .catch no builder)
    try {
      await supabase.from("audit_logs").insert({
        store_id: storeId,
        actor_id: actorId,
        action: `trip.${source}`,
        entity_type: "tourism_trip",
        entity_id: tripId,
        details: {
          summary,
          source,
          changes_count: computedChanges.length,
          changes: computedChanges.slice(0, 25),
          ...(metadata ? { metadata } : {}),
        },
      });
    } catch {
      // falha best-effort em audit_logs não deve abortar a operação da viagem
    }
  } catch (err) {
    console.warn("[trip-audit-recorder] Aviso ao gravar telemetria de versão:", err);
  }
}
