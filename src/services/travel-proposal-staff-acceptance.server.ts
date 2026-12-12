import { createHash } from "node:crypto";

export interface StaffProposalAcceptanceParams {
  supabase: any;
  storeId: string;
  proposalId: string;
  actorProfileId: string;
  proposalRow: Record<string, any>;
  clientDocument?: string | null;
  leadPassenger?: {
    name?: string | null;
    document?: string | null;
    birthDate?: string | null;
    phone?: string | null;
    email?: string | null;
  } | null;
  reason?: string;
}

/**
 * Garante que uma proposta turística possua aceite válido e fingerprint SHA-256
 * quando um administrador/staff autoriza conversão direta em viagem ou emissão
 * de contrato para assinatura do cliente.
 */
export async function ensureStaffProposalAcceptanceForAction(
  params: StaffProposalAcceptanceParams,
): Promise<void> {
  const {
    supabase,
    storeId,
    proposalId,
    actorProfileId,
    proposalRow,
    clientDocument,
    leadPassenger,
    reason = "staff_admin_direct_issuance",
  } = params;

  const existingSnapshotHash = proposalRow.snapshot_hash ? String(proposalRow.snapshot_hash) : null;
  if (
    proposalRow.status === "approved" &&
    proposalRow.acceptance_status === "accepted" &&
    existingSnapshotHash
  ) {
    const { data: existingAcceptance } = await supabase
      .from("travel_proposal_acceptances")
      .select("id, status, proposal_snapshot_hash, acceptance_fingerprint")
      .eq("store_id", storeId)
      .eq("proposal_id", proposalId)
      .maybeSingle();

    if (
      existingAcceptance &&
      existingAcceptance.status === "accepted" &&
      existingAcceptance.proposal_snapshot_hash === existingSnapshotHash &&
      existingAcceptance.acceptance_fingerprint
    ) {
      return;
    }
  }

  const nowIso = new Date().toISOString();
  const { data: updatedProposal, error: updateError } = await supabase
    .from("travel_proposals")
    .update({
      status: "approved",
      acceptance_status: "accepted",
      canonical_status: "approved",
      approved_at: proposalRow.approved_at || nowIso,
    })
    .eq("id", proposalId)
    .eq("store_id", storeId)
    .select("id, snapshot_hash, options, client_name, client_email, client_whatsapp, adults_count, children_count")
    .single();

  if (updateError || !updatedProposal?.snapshot_hash) {
    throw new Error(
      `Não foi possível autorizar a proposta para emissão/conversão: ${updateError?.message || "snapshot ausente"}`,
    );
  }

  const options = Array.isArray(updatedProposal.options) ? updatedProposal.options : [];
  const selectedOption =
    options.length > 0
      ? options.find((o: any) => o?.is_recommended || o?.isRecommended) || options[0]
      : null;
  const selectedOptionId =
    selectedOption && typeof selectedOption.id === "string" ? selectedOption.id : null;

  const passengerName =
    leadPassenger?.name?.trim() ||
    String(updatedProposal.client_name || proposalRow.client_name || "Passageiro Titular").trim() ||
    "Passageiro Titular";
  const passengerDocument =
    leadPassenger?.document?.trim() ||
    clientDocument?.trim() ||
    (proposalRow.client_document ? String(proposalRow.client_document).trim() : "") ||
    null;

  const passengerManifest = [
    {
      name: passengerName,
      full_name: passengerName,
      document: passengerDocument,
      birth_date: leadPassenger?.birthDate || null,
      phone: leadPassenger?.phone || updatedProposal.client_whatsapp || null,
      email: leadPassenger?.email || updatedProposal.client_email || null,
      is_lead: true,
    },
  ];

  const fingerprint = createHash("sha256")
    .update(`${storeId}:${proposalId}:${updatedProposal.snapshot_hash}:${actorProfileId}:${nowIso}`)
    .digest("hex");

  const { error: acceptanceError } = await supabase
    .from("travel_proposal_acceptances")
    .upsert(
      {
        store_id: storeId,
        proposal_id: proposalId,
        status: "accepted",
        proposal_snapshot_hash: updatedProposal.snapshot_hash,
        terms_version: "travel-v1",
        accepted_by_name: passengerName,
        accepted_by_email: updatedProposal.client_email || null,
        accepted_at: nowIso,
        acceptance_fingerprint: fingerprint,
        selected_option_id: selectedOptionId,
        passenger_manifest: passengerManifest,
        idempotency_key: `staff-direct:${storeId}:${proposalId}`,
        evidence: {
          source: "staff_admin_direct",
          actor_profile_id: actorProfileId,
          reason,
        },
      },
      { onConflict: "store_id,proposal_id" },
    );

  if (acceptanceError) {
    throw new Error(
      `Não foi possível registrar a autorização administrativa da proposta: ${acceptanceError.message}`,
    );
  }
}
