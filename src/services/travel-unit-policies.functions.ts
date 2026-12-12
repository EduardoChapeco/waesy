/**
 * travel-unit-policies.functions.ts — Ondas 2 & 5 (SPEC-001)
 * BFF Zero-Trust para políticas operacionais versionadas por unidade (SMO vs Chapecó)
 * e monitores de check-in ida/volta por companhia/trecho.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity, STAFF_ROLES } from "@/lib/server-access";
import {
  resolveEffectiveUnitPolicy,
  type EffectiveUnitPolicy,
  type TravelUnitPolicyRecord,
} from "@/lib/tourism/unit-policy-and-approvals";
import {
  evaluateCheckinWindowPolicy,
  type CheckinMonitorStatus,
  type CheckinWindowPolicyResult,
} from "@/lib/tourism/checkin-window-policy";

export const getEffectiveUnitPolicyFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      unitId: z.string().trim().min(1).max(80),
      atIso: z.string().datetime().optional(),
    }),
  )
  .handler(async ({ data }): Promise<EffectiveUnitPolicy> => {
    const identity = await getServerIdentity();
    const effectiveStoreId = data.storeId || identity.store_id;
    if (!effectiveStoreId) throw new Error("Identificador da agência não fornecido.");
    assertStoreAccess(identity, STAFF_ROLES, effectiveStoreId);

    const db = getServerClient();
    const { data: rows, error } = await db
      .from("travel_unit_policies")
      .select(
        "id, store_id, unit_id, unit_label, effective_from, effective_to, require_signed_contract_before_issuance, allow_tight_deadline_exception, default_origin_iata, default_nights, policy_json",
      )
      .eq("store_id", effectiveStoreId)
      .eq("unit_id", data.unitId)
      .order("effective_from", { ascending: false })
      .limit(20);

    if (error) throw new Error(`Erro ao carregar política da unidade: ${error.message}`);
    return resolveEffectiveUnitPolicy(
      (rows || []) as TravelUnitPolicyRecord[],
      effectiveStoreId,
      data.unitId,
      data.atIso || new Date().toISOString(),
    );
  });

export const createVersionedUnitPolicyFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      unitId: z.string().trim().min(1).max(80),
      unitLabel: z.string().trim().min(2).max(120),
      effectiveFrom: z.string().datetime().optional(),
      effectiveTo: z.string().datetime().optional().nullable(),
      requireSignedContractBeforeIssuance: z.boolean().default(true),
      allowTightDeadlineException: z.boolean().default(false),
      defaultOriginIata: z.string().trim().length(3).optional().nullable(),
      defaultNights: z.number().int().min(1).max(60).optional().nullable(),
      policyJson: z.record(z.string(), z.unknown()).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const effectiveStoreId = data.storeId || identity.store_id;
    if (!effectiveStoreId) throw new Error("Identificador da agência não fornecido.");
    assertStoreAccess(identity, ["owner", "admin", "manager"], effectiveStoreId);

    const db = getServerClient();
    const { data: inserted, error } = await db
      .from("travel_unit_policies")
      .insert({
        store_id: effectiveStoreId,
        unit_id: data.unitId,
        unit_label: data.unitLabel,
        effective_from: data.effectiveFrom || new Date().toISOString(),
        effective_to: data.effectiveTo ?? null,
        require_signed_contract_before_issuance: data.requireSignedContractBeforeIssuance,
        allow_tight_deadline_exception: data.allowTightDeadlineException,
        default_origin_iata: data.defaultOriginIata ? data.defaultOriginIata.toUpperCase() : null,
        default_nights: data.defaultNights ?? null,
        policy_json: data.policyJson || {},
        created_by: identity.id,
      })
      .select("id, store_id, unit_id, unit_label, effective_from, require_signed_contract_before_issuance")
      .single();

    if (error) throw new Error(`Erro ao versionar política da unidade: ${error.message}`);
    return inserted;
  });

export const listTripCheckinMonitorsFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      tripId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const effectiveStoreId = data.storeId || identity.store_id;
    if (!effectiveStoreId) throw new Error("Identificador da agência não fornecido.");
    assertStoreAccess(identity, STAFF_ROLES, effectiveStoreId);

    const db = getServerClient();
    const { data: rows, error } = await db
      .from("travel_flight_checkin_monitors")
      .select("*")
      .eq("store_id", effectiveStoreId)
      .eq("trip_id", data.tripId)
      .order("departure_at_utc", { ascending: true });

    if (error) throw new Error(`Erro ao listar monitores de check-in: ${error.message}`);
    return rows || [];
  });

export const evaluateAndTrackSegmentCheckinFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      tripId: z.string().uuid(),
      segmentKey: z.string().trim().min(3).max(80),
      airlineCode: z.string().trim().min(2).max(3),
      flightNumber: z.string().trim().min(2).max(20),
      departureAtUtc: z.string().datetime(),
      localTimezone: z.string().trim().min(3).max(60).default("America/Sao_Paulo"),
      isInternational: z.boolean().default(false),
      alreadyCheckedInByAirline: z.boolean().default(false),
      passengerDataConfirmedForLatamAuto: z.boolean().default(false),
      airlineEvidenceRef: z.string().trim().max(240).optional().nullable(),
    }),
  )
  .handler(async ({ data }): Promise<{ policy: CheckinWindowPolicyResult; persistedStatus: CheckinMonitorStatus }> => {
    const identity = await getServerIdentity();
    const effectiveStoreId = data.storeId || identity.store_id;
    if (!effectiveStoreId) throw new Error("Identificador da agência não fornecido.");
    assertStoreAccess(identity, STAFF_ROLES, effectiveStoreId);

    const policy = evaluateCheckinWindowPolicy({
      airlineCode: data.airlineCode,
      isInternational: data.isInternational,
      departureAtUtc: data.departureAtUtc,
      alreadyCheckedInByAirline: data.alreadyCheckedInByAirline,
      passengerDataConfirmedForLatamAuto: data.passengerDataConfirmedForLatamAuto,
      hasAirlineConfirmationEvidence: Boolean(data.airlineEvidenceRef?.trim()),
    });

    const db = getServerClient();
    const { error } = await db.from("travel_flight_checkin_monitors").upsert(
      {
        store_id: effectiveStoreId,
        trip_id: data.tripId,
        segment_key: data.segmentKey,
        airline_code: policy.airlineCode,
        flight_number: data.flightNumber,
        departure_at_utc: data.departureAtUtc,
        local_timezone: data.localTimezone,
        status: policy.recommendedStatus,
        latam_auto_eligible: policy.latamAutoCheckinEligible,
        airline_evidence_ref: data.airlineEvidenceRef?.trim() || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "store_id,trip_id,segment_key" },
    );

    if (error) throw new Error(`Erro ao persistir monitor de check-in: ${error.message}`);
    return { policy, persistedStatus: policy.recommendedStatus };
  });
