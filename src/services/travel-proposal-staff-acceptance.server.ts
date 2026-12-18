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
  additionalPassengers?: Array<{
    name: string;
    document?: string;
    birthDate?: string;
    email?: string;
    phone?: string;
  }>;
  reason?: string;
}

export function normalizeAndValidateCpfCnpj(raw?: string | null): string | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length !== 11 && digits.length !== 14) {
    throw new Error(
      "CPF ou CNPJ do contratante inválido. Informe 11 dígitos (CPF), 14 dígitos (CNPJ) ou deixe em branco.",
    );
  }
  return digits;
}

function sanitizeOptionalDocument(raw?: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const digits = String(raw).replace(/\D/g, "");
  return digits.length === 11 || digits.length === 14 ? digits : null;
}

function sanitizeIsoDateOnly(raw?: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  return match ? match[1] : null;
}

function resolveCanonicalSelectedOptionId(optionsRaw: unknown): string | null {
  const options = Array.isArray(optionsRaw) ? optionsRaw : [];
  if (options.length === 0) return null;
  const selected =
    options.find((o: any) => o?.is_recommended || o?.isRecommended) || options[0];
  return selected && typeof selected.id === "string" && selected.id.trim()
    ? selected.id.trim()
    : null;
}

function isOptionIdValidForProposal(optionsRaw: unknown, selectedOptionId: unknown): boolean {
  const options = Array.isArray(optionsRaw) ? optionsRaw : [];
  if (options.length === 0) {
    return selectedOptionId === null || selectedOptionId === undefined;
  }
  if (typeof selectedOptionId !== "string" || !selectedOptionId.trim()) return false;
  return options.some((o: any) => o?.id === selectedOptionId);
}

async function loadLeadPassengersForManifest(
  supabase: any,
  storeId: string,
  leadId?: string | null,
): Promise<Array<Record<string, any>>> {
  if (!leadId) return [];
  try {
    const { data: leadRow } = await supabase
      .from("leads_crm")
      .select("pax_list")
      .eq("id", leadId)
      .eq("store_id", storeId)
      .maybeSingle();
    return Array.isArray(leadRow?.pax_list) ? leadRow.pax_list : [];
  } catch {
    return [];
  }
}

function buildCanonicalPassengerManifest(params: {
  leadPassenger?: StaffProposalAcceptanceParams["leadPassenger"];
  additionalPassengers?: Array<{
    name: string;
    document?: string;
    birthDate?: string;
    email?: string;
    phone?: string;
  }>;
  explicitDocument: string | null;
  fallbackDocument: string | null;
  proposalRow: Record<string, any>;
  leadPaxList: Array<Record<string, any>>;
}): Array<Record<string, any>> {
  const { leadPassenger, additionalPassengers = [], explicitDocument, fallbackDocument, proposalRow, leadPaxList } = params;

  const passengerName =
    leadPassenger?.name?.trim() ||
    String(proposalRow.client_name || "Passageiro Titular").trim() ||
    "Passageiro Titular";
  const leadBirthDate = sanitizeIsoDateOnly(leadPassenger?.birthDate);
  const leadDoc = explicitDocument || fallbackDocument;

  const manifest: Array<Record<string, any>> = [
    {
      name: passengerName,
      full_name: passengerName,
      document: leadDoc,
      birthDate: leadBirthDate,
      birth_date: leadBirthDate,
      phone: leadPassenger?.phone?.trim() || proposalRow.client_whatsapp || null,
      email: leadPassenger?.email?.trim() || proposalRow.client_email || null,
      is_lead: true,
    },
  ];

  const seenNames = new Set<string>([passengerName.toLowerCase()]);
  const mergedExtraPax: Array<Record<string, any>> = [...additionalPassengers, ...leadPaxList];
  for (const rawPax of mergedExtraPax) {
    if (manifest.length >= 40) break;
    const rawName = String(rawPax?.name || rawPax?.full_name || "").trim();
    if (rawName.length < 2) continue;
    const key = rawName.toLowerCase();
    if (seenNames.has(key)) {
      // Enriquece o titular com documento/nascimento do lead se ainda ausentes
      if (manifest[0] && manifest[0].name.toLowerCase() === key) {
        if (!manifest[0].document) {
          manifest[0].document = sanitizeOptionalDocument(rawPax?.document || rawPax?.cpf);
        }
        const paxBirth = sanitizeIsoDateOnly(rawPax?.birthDate || rawPax?.birth_date);
        if (!manifest[0].birthDate && paxBirth) {
          manifest[0].birthDate = paxBirth;
          manifest[0].birth_date = paxBirth;
        }
      }
      continue;
    }
    seenNames.add(key);
    const paxBirth = sanitizeIsoDateOnly(rawPax?.birthDate || rawPax?.birth_date);
    manifest.push({
      name: rawName,
      full_name: rawName,
      document: sanitizeOptionalDocument(rawPax?.document || rawPax?.cpf || rawPax?.rg),
      birthDate: paxBirth,
      birth_date: paxBirth,
      phone: typeof rawPax?.phone === "string" && rawPax.phone.trim() ? rawPax.phone.trim() : null,
      email: typeof rawPax?.email === "string" && rawPax.email.trim() ? rawPax.email.trim() : null,
      role: typeof rawPax?.role === "string" && rawPax.role.trim() ? rawPax.role.trim() : undefined,
      is_lead: false,
    });
  }

  return manifest;
}

/**
 * Garante que uma proposta turística possua aceite válido e fingerprint SHA-256
 * quando um administrador/staff autoriza conversão direta em viagem ou emissão
 * de contrato para assinatura do cliente.
 *
 * IMPORTANTE: `travel_proposal_acceptances` utiliza índice único PARCIAL
 * (`uq_travel_proposal_acceptances_active_proposal` WHERE `status = 'accepted'`)
 * para preservar histórico de aceites `superseded`/`revoked`.
 * Por isso, NUNCA use `.upsert(..., { onConflict: "store_id,proposal_id" })` —
 * o PostgREST/PostgreSQL rejeita `ON CONFLICT` sem predicado parcial.
 */
export async function ensureStaffProposalAcceptanceForAction(
  params: StaffProposalAcceptanceParams,
): Promise<{ acceptanceId?: string; snapshotHash: string; selectedOptionId: string | null }> {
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

  // 1. Valida CPF/CNPJ explicitamente informado ANTES de qualquer mutação no banco
  const validatedExplicitDoc =
    normalizeAndValidateCpfCnpj(leadPassenger?.document) ??
    normalizeAndValidateCpfCnpj(clientDocument);
  const fallbackStoredDoc =
    sanitizeOptionalDocument(proposalRow.client_document) ??
    sanitizeOptionalDocument(proposalRow.pricing?.client_document);

  const existingSnapshotHash = proposalRow.snapshot_hash ? String(proposalRow.snapshot_hash) : null;

  // 2. Verifica se já existe aceite ATIVO (status = 'accepted') válido para o snapshot atual
  if (
    proposalRow.status === "approved" &&
    proposalRow.acceptance_status === "accepted" &&
    existingSnapshotHash
  ) {
    const { data: activeRows, error: activeReadError } = await supabase
      .from("travel_proposal_acceptances")
      .select("id, status, proposal_snapshot_hash, acceptance_fingerprint, selected_option_id, passenger_manifest")
      .eq("store_id", storeId)
      .eq("proposal_id", proposalId)
      .eq("status", "accepted")
      .order("created_at", { ascending: false })
      .limit(5);

    if (activeReadError) {
      throw new Error(
        `Não foi possível consultar a autorização administrativa da proposta: ${activeReadError.message}`,
      );
    }

    const activeAcceptance = Array.isArray(activeRows) ? activeRows[0] : activeRows || null;
    const hasValidManifest =
      Array.isArray(activeAcceptance?.passenger_manifest) &&
      activeAcceptance.passenger_manifest.length >= 1;

    if (
      activeAcceptance &&
      activeAcceptance.status === "accepted" &&
      activeAcceptance.proposal_snapshot_hash === existingSnapshotHash &&
      activeAcceptance.acceptance_fingerprint &&
      hasValidManifest &&
      isOptionIdValidForProposal(proposalRow.options, activeAcceptance.selected_option_id)
    ) {
      // Se o staff forneceu CPF/CNPJ explicitamente e o titular do manifesto não tinha (ou difere), sincroniza
      if (validatedExplicitDoc) {
        const currentManifest = [...activeAcceptance.passenger_manifest];
        const currentLead = currentManifest[0] && typeof currentManifest[0] === "object" ? currentManifest[0] : null;
        const currentLeadDoc = sanitizeOptionalDocument(currentLead?.document);
        if (currentLead && currentLeadDoc !== validatedExplicitDoc) {
          currentManifest[0] = { ...currentLead, document: validatedExplicitDoc };
          await supabase
            .from("travel_proposal_acceptances")
            .update({ passenger_manifest: currentManifest })
            .eq("id", activeAcceptance.id)
            .eq("store_id", storeId);
        }
      }
      return {
        acceptanceId: activeAcceptance.id,
        snapshotHash: existingSnapshotHash,
        selectedOptionId: activeAcceptance.selected_option_id ?? null,
      };
    }
  }

  // 3. Captura estado anterior para rollback defensivo caso o registro do aceite falhe
  const previousProposalState = {
    status: proposalRow.status ?? "draft",
    acceptance_status: proposalRow.acceptance_status ?? "pending",
    canonical_status: proposalRow.canonical_status ?? "draft",
    approved_at: proposalRow.approved_at ?? null,
  };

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
    .select(
      "id, budget_id, lead_id, snapshot_hash, options, client_name, client_email, client_whatsapp, adults_count, children_count, pricing",
    )
    .single();

  if (updateError || !updatedProposal?.snapshot_hash) {
    throw new Error(
      `Não foi possível autorizar a proposta para emissão/conversão: ${updateError?.message || "snapshot ausente"}`,
    );
  }

  const snapshotHash = String(updatedProposal.snapshot_hash);
  const selectedOptionId = resolveCanonicalSelectedOptionId(updatedProposal.options);
  const leadPaxList = await loadLeadPassengersForManifest(
    supabase,
    storeId,
    updatedProposal.lead_id || proposalRow.lead_id || null,
  );
  const passengerManifest = buildCanonicalPassengerManifest({
    leadPassenger,
    additionalPassengers: (params as any).additionalPassengers || [],
    explicitDocument: validatedExplicitDoc,
    fallbackDocument: fallbackStoredDoc,
    proposalRow: { ...proposalRow, ...updatedProposal },
    leadPaxList,
  });
  const passengerName = String(passengerManifest[0]?.name || "Passageiro Titular");

  // Resolve nome real do colaborador que autorizou internamente (nunca atribuir ao cliente)
  let staffActorName = "Equipe da Agência";
  if (actorProfileId) {
    try {
      const { data: actorProfile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", actorProfileId)
        .maybeSingle();
      if (typeof actorProfile?.full_name === "string" && actorProfile.full_name.trim().length >= 2) {
        staffActorName = actorProfile.full_name.trim();
      }
    } catch {
      // Fallback seguro sem bloquear a operação
    }
  }

  const fingerprint = createHash("sha256")
    .update(`${storeId}:${proposalId}:${snapshotHash}:${actorProfileId}:${nowIso}`)
    .digest("hex");

  const acceptanceFields = {
    budget_id: updatedProposal.budget_id || proposalRow.budget_id || null,
    status: "accepted",
    proposal_snapshot_hash: snapshotHash,
    terms_version: "travel-v1",
    accepted_by_name: staffActorName,
    accepted_by_email: null,
    accepted_at: nowIso,
    acceptance_fingerprint: fingerprint,
    selected_option_id: selectedOptionId,
    passenger_manifest: passengerManifest,
    evidence: {
      source: "staff_admin_direct",
      actor_profile_id: actorProfileId,
      actor_name: staffActorName,
      client_name: passengerName,
      client_email: updatedProposal.client_email || proposalRow.client_email || null,
      reason,
      authorized_at: nowIso,
    },
  };

  const rollbackProposalOnFailure = async () => {
    try {
      await supabase
        .from("travel_proposals")
        .update(previousProposalState)
        .eq("id", proposalId)
        .eq("store_id", storeId);
    } catch {
      // Best-effort rollback; erro original será propagado
    }
  };

  try {
    // 4. Inspeciona aceites ativos (status = 'accepted') existentes para respeitar índice único parcial
    const { data: existingActiveRows, error: lookupErr } = await supabase
      .from("travel_proposal_acceptances")
      .select("id, proposal_snapshot_hash, acceptance_fingerprint")
      .eq("store_id", storeId)
      .eq("proposal_id", proposalId)
      .eq("status", "accepted")
      .order("created_at", { ascending: false })
      .limit(10);

    if (lookupErr) {
      throw new Error(lookupErr.message);
    }

    const activeList = Array.isArray(existingActiveRows) ? existingActiveRows : [];
    const matchingActive = activeList.find((row: any) => row?.proposal_snapshot_hash === snapshotHash);
    const staleActiveIds = activeList
      .filter((row: any) => row?.id && row.id !== matchingActive?.id)
      .map((row: any) => row.id);

    if (staleActiveIds.length > 0) {
      const { error: supersedeErr } = await supabase
        .from("travel_proposal_acceptances")
        .update({ status: "superseded" })
        .in("id", staleActiveIds)
        .eq("store_id", storeId);
      if (supersedeErr) {
        throw new Error(supersedeErr.message);
      }
    }

    if (matchingActive?.id) {
      const { data: updatedAcceptance, error: updateAccErr } = await supabase
        .from("travel_proposal_acceptances")
        .update(acceptanceFields)
        .eq("id", matchingActive.id)
        .eq("store_id", storeId)
        .select("id")
        .single();

      if (updateAccErr) {
        throw new Error(updateAccErr.message);
      }

      return {
        acceptanceId: updatedAcceptance?.id || matchingActive.id,
        snapshotHash,
        selectedOptionId,
      };
    }

    // 5. Insere novo aceite vigente sem ON CONFLICT parcial (chave idempotente vinculada ao snapshot)
    const idempotencyKey = `staff-direct:${storeId}:${proposalId}:${snapshotHash}`;
    const { data: insertedAcceptance, error: insertErr } = await supabase
      .from("travel_proposal_acceptances")
      .insert({
        store_id: storeId,
        proposal_id: proposalId,
        idempotency_key: idempotencyKey,
        ...acceptanceFields,
      })
      .select("id")
      .single();

    if (insertErr) {
      // Trata condição de corrida (duplo clique simultâneo) via código Postgres 23505
      if (insertErr.code === "23505") {
        const { data: concurrentRows } = await supabase
          .from("travel_proposal_acceptances")
          .select("id, proposal_snapshot_hash, acceptance_fingerprint, selected_option_id")
          .eq("store_id", storeId)
          .eq("proposal_id", proposalId)
          .eq("status", "accepted")
          .order("created_at", { ascending: false })
          .limit(1);
        const concurrent = Array.isArray(concurrentRows) ? concurrentRows[0] : null;
        if (concurrent?.id && concurrent.proposal_snapshot_hash === snapshotHash && concurrent.acceptance_fingerprint) {
          return {
            acceptanceId: concurrent.id,
            snapshotHash,
            selectedOptionId: concurrent.selected_option_id ?? selectedOptionId,
          };
        }
      }
      throw new Error(insertErr.message);
    }

    return {
      acceptanceId: insertedAcceptance?.id,
      snapshotHash,
      selectedOptionId,
    };
  } catch (err: any) {
    await rollbackProposalOnFailure();
    throw new Error(
      `Não foi possível registrar a autorização administrativa da proposta: ${err?.message || "erro desconhecido"}`,
    );
  }
}
