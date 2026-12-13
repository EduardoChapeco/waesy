/**
 * Propagação bidirecional canônica após emissão de contrato a partir de proposta.
 * Mantém sincronizados:
 *  - `contracts` (lead_id, customer_id, entity_type, entity_id, metadata.trip_id)
 *  - `leads_crm` (custom_fields.contract_ids, linked_contract_id, last_contract_token, last_contract_at)
 *  - `lead_activities` (evento `contract_issued`)
 *  - `contract_audit_chain` (evento `CREATED`, idempotente)
 *
 * Todas as escritas auxiliares são não-bloqueantes e estritamente escopadas por `store_id`.
 */
export async function propagateProposalContractIssuance(params: {
  supabase: any;
  storeId: string;
  actorProfileId: string;
  contractId: string;
  publicToken: string;
  contractTitle: string;
  proposalId: string;
  proposalRow?: Record<string, any> | null;
  totalValueCents?: number;
}): Promise<void> {
  const {
    supabase,
    storeId,
    actorProfileId,
    contractId,
    publicToken,
    contractTitle,
    proposalId,
    proposalRow,
    totalValueCents = 0,
  } = params;

  if (!proposalRow) return;

  const leadId = typeof proposalRow.lead_id === "string" && proposalRow.lead_id ? proposalRow.lead_id : null;
  let customerId =
    typeof proposalRow.customer_id === "string" && proposalRow.customer_id
      ? proposalRow.customer_id
      : null;
  const convertedTripId =
    typeof proposalRow.converted_trip_id === "string" && proposalRow.converted_trip_id
      ? proposalRow.converted_trip_id
      : null;

  let leadRow: Record<string, any> | null = null;
  if (leadId) {
    try {
      const { data } = await supabase
        .from("leads_crm")
        .select("id, customer_id, custom_fields")
        .eq("id", leadId)
        .eq("store_id", storeId)
        .maybeSingle();
      if (data) {
        leadRow = data;
        if (!customerId && typeof data.customer_id === "string" && data.customer_id) {
          customerId = data.customer_id;
        }
      }
    } catch {
      // Não bloqueia propagação restante
    }
  }

  // 1. Vincula colunas relacionais no contrato canônico (`lead_id`, `customer_id`, `entity_type`, `entity_id`, `metadata.trip_id`)
  try {
    const contractRelPatch: Record<string, any> = {
      entity_type: "travel_proposal",
      entity_id: proposalId,
    };
    if (leadId) contractRelPatch.lead_id = leadId;
    if (customerId) contractRelPatch.customer_id = customerId;

    if (convertedTripId) {
      const { data: currentContract } = await supabase
        .from("contracts")
        .select("metadata")
        .eq("id", contractId)
        .maybeSingle();
      const existingMeta =
        currentContract?.metadata && typeof currentContract.metadata === "object"
          ? (currentContract.metadata as Record<string, any>)
          : {};
      if (!existingMeta.trip_id) {
        contractRelPatch.metadata = {
          ...existingMeta,
          trip_id: convertedTripId,
          ...(leadId ? { lead_id: leadId } : {}),
          ...(customerId ? { customer_id: customerId } : {}),
        };
      }
    }

    await supabase
      .from("contracts")
      .update(contractRelPatch)
      .eq("id", contractId)
      .eq("store_id", storeId);
  } catch {
    // Propagação relacional não-bloqueante
  }

  // 2. Propaga contrato emitido para o CRM (`leads_crm` + `lead_activities`)
  if (leadId && leadRow) {
    try {
      const prevFields =
        leadRow.custom_fields && typeof leadRow.custom_fields === "object"
          ? (leadRow.custom_fields as Record<string, any>)
          : {};
      const existingIds = Array.isArray(prevFields.contract_ids)
        ? (prevFields.contract_ids as string[])
        : [];
      const alreadyLinked = existingIds.includes(contractId);
      const nextIds = Array.from(new Set([...existingIds, contractId]));

      await supabase
        .from("leads_crm")
        .update({
          custom_fields: {
            ...prevFields,
            contract_ids: nextIds,
            linked_contract_id: contractId,
            last_contract_token: publicToken,
            last_contract_at: new Date().toISOString(),
          },
          updated_at: new Date().toISOString(),
        })
        .eq("id", leadId)
        .eq("store_id", storeId);

      if (!alreadyLinked) {
        await supabase.from("lead_activities").insert({
          lead_id: leadId,
          store_id: storeId,
          author_id: actorProfileId,
          type: "contract_issued",
          content: `Contrato emitido a partir da proposta: "${contractTitle}" (Token: ${publicToken})`,
          metadata: {
            contract_id: contractId,
            proposal_id: proposalId,
            public_token: publicToken,
          },
        });
      }
    } catch {
      // Sincronização CRM não-bloqueante
    }
  }

  // 3. Registra entrada inicial na cadeia forense `contract_audit_chain` (idempotente)
  try {
    const { data: existingAudit } = await supabase
      .from("contract_audit_chain")
      .select("id")
      .eq("contract_id", contractId)
      .eq("action", "CREATED")
      .limit(1);

    const hasAudit = Array.isArray(existingAudit) ? existingAudit.length > 0 : Boolean(existingAudit);
    if (!hasAudit) {
      await supabase.from("contract_audit_chain").insert({
        contract_id: contractId,
        store_id: storeId,
        action: "CREATED",
        actor_profile: actorProfileId,
        payload_hash: publicToken,
        metadata: {
          proposal_id: proposalId,
          lead_id: leadId,
          trip_id: convertedTripId,
          total_value_cents: totalValueCents,
        },
      });
    }
  } catch {
    // Trilha de auditoria não-bloqueante
  }
}
