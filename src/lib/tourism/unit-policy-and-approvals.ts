/**
 * unit-policy-and-approvals.ts — Ondas 2, 3 & 4 (SPEC-001)
 * Políticas operacionais versionadas por unidade (ex.: SMO vs Chapecó),
 * trava determinística de contrato assinado antes da emissão e validação de aprovações duráveis do Copilot.
 */

export interface TravelUnitPolicyRecord {
  id: string;
  store_id: string;
  unit_id: string;
  unit_label: string;
  effective_from: string;
  effective_to?: string | null;
  require_signed_contract_before_issuance: boolean;
  allow_tight_deadline_exception: boolean;
  default_origin_iata?: string | null;
  default_nights?: number | null;
  policy_json?: Record<string, unknown>;
}

export interface EffectiveUnitPolicy {
  storeId: string;
  unitId: string;
  unitLabel: string;
  policyVersionId: string | null;
  requireSignedContractBeforeIssuance: boolean;
  allowTightDeadlineException: boolean;
  defaultOriginIata: string | null;
  defaultNights: number | null;
}

/**
 * Resolve a política vigente para (storeId, unitId) na data de referência.
 * Nunca aplica defaults de outra unidade (ex.: XAP / 5 noites de SMO não vazam para Chapecó).
 */
export function resolveEffectiveUnitPolicy(
  policies: TravelUnitPolicyRecord[],
  storeId: string,
  unitId: string,
  atIso: string = new Date().toISOString(),
): EffectiveUnitPolicy {
  const refTime = Date.parse(atIso);
  const matching = policies
    .filter((p) => p.store_id === storeId && p.unit_id === unitId)
    .filter((p) => {
      const from = Date.parse(p.effective_from);
      const to = p.effective_to ? Date.parse(p.effective_to) : Number.POSITIVE_INFINITY;
      return !Number.isNaN(from) && refTime >= from && refTime <= to;
    })
    .sort((a, b) => Date.parse(b.effective_from) - Date.parse(a.effective_from));

  const active = matching[0];
  if (!active) {
    return {
      storeId,
      unitId,
      unitLabel: unitId,
      policyVersionId: null,
      requireSignedContractBeforeIssuance: true,
      allowTightDeadlineException: false,
      defaultOriginIata: null,
      defaultNights: null,
    };
  }

  return {
    storeId: active.store_id,
    unitId: active.unit_id,
    unitLabel: active.unit_label,
    policyVersionId: active.id,
    requireSignedContractBeforeIssuance: active.require_signed_contract_before_issuance,
    allowTightDeadlineException: active.allow_tight_deadline_exception,
    defaultOriginIata: active.default_origin_iata ?? null,
    defaultNights: active.default_nights ?? null,
  };
}

export interface ContractBeforeIssuanceDecision {
  canIssue: boolean;
  autoIssueAllowed: false;
  blockingReasons: string[];
  warningReasons: string[];
  requiresManualManagerOverride: boolean;
}

/**
 * Trava determinística (fora do LLM): política piloto exige contrato assinado antes da emissão.
 * Mesmo em prazo apertado ou carência, NUNCA autoriza auto-emissão.
 */
export function evaluateContractBeforeIssuancePolicy(input: {
  contractStatus: "missing" | "draft" | "sent" | "signed" | "cancelled";
  openDocumentConflictsCount: number;
  hoursUntilTicketingDeadline?: number | null;
  unitPolicy: Pick<EffectiveUnitPolicy, "requireSignedContractBeforeIssuance" | "allowTightDeadlineException">;
}): ContractBeforeIssuanceDecision {
  const blockingReasons: string[] = [];
  const warningReasons: string[] = [];

  if (input.openDocumentConflictsCount > 0) {
    blockingReasons.push(
      `Existem ${input.openDocumentConflictsCount} conflito(s) documental(is) aberto(s) que impedem a emissão.`,
    );
  }

  const isTightDeadline =
    typeof input.hoursUntilTicketingDeadline === "number" && input.hoursUntilTicketingDeadline <= 6;

  if (input.unitPolicy.requireSignedContractBeforeIssuance && input.contractStatus !== "signed") {
    if (isTightDeadline && input.unitPolicy.allowTightDeadlineException) {
      warningReasons.push(
        "Prazo apertado de emissão sem contrato assinado: exige aprovação nominal de gerência (auto-emissão bloqueada).",
      );
      return {
        canIssue: false,
        autoIssueAllowed: false,
        blockingReasons: [
          ...blockingReasons,
          "Contrato ainda não assinado (exceção de prazo apertado requer override manual auditado).",
        ],
        warningReasons,
        requiresManualManagerOverride: blockingReasons.length === 0,
      };
    }

    blockingReasons.push(
      `Política da unidade exige contrato assinado antes da emissão (status atual: ${input.contractStatus}).`,
    );
  }

  if (isTightDeadline && input.contractStatus === "signed") {
    warningReasons.push("Janela de emissão apertada (<= 6h): priorizar conferência manual.");
  }

  return {
    canIssue: blockingReasons.length === 0,
    autoIssueAllowed: false,
    blockingReasons,
    warningReasons,
    requiresManualManagerOverride: false,
  };
}

export interface BoundCopilotApprovalRecord {
  id: string;
  store_id: string;
  execution_id: string;
  actor_id: string;
  tool_name: string;
  action_tier: "READ" | "DRAFT" | "WRITE" | "EXTERNAL_WRITE" | "FINANCIAL";
  target_ref: string;
  payload_sha256: string;
  status: "awaiting_approval" | "approved" | "rejected" | "expired" | "consumed" | "uncertain_outcome";
  expires_at: string;
}

export async function computeCanonicalPayloadSha256(payload: unknown): Promise<string> {
  const stableJson = JSON.stringify(sortKeysDeep(payload));
  const bytes = new TextEncoder().encode(stableJson);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = sortKeysDeep((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

export async function validateBoundActionApproval(
  approval: BoundCopilotApprovalRecord,
  request: {
    storeId: string;
    actorId: string;
    toolName: string;
    targetRef: string;
    payload: unknown;
    nowIso?: string;
  },
): Promise<{ valid: boolean; reason?: string }> {
  if (approval.store_id !== request.storeId) {
    return { valid: false, reason: "tenant_mismatch" };
  }
  if (approval.actor_id !== request.actorId) {
    return { valid: false, reason: "actor_mismatch" };
  }
  if (approval.tool_name !== request.toolName || approval.target_ref !== request.targetRef) {
    return { valid: false, reason: "action_or_target_mismatch" };
  }
  if (approval.status !== "approved") {
    return { valid: false, reason: `invalid_status:${approval.status}` };
  }
  const nowMs = Date.parse(request.nowIso || new Date().toISOString());
  if (nowMs > Date.parse(approval.expires_at)) {
    return { valid: false, reason: "approval_expired" };
  }
  const currentHash = await computeCanonicalPayloadSha256(request.payload);
  if (currentHash !== approval.payload_sha256) {
    return { valid: false, reason: "payload_mutated_requires_reapproval" };
  }
  return { valid: true };
}
