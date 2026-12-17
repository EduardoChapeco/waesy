import {
  canonicalizeWhatsAppPhoneDigits,
  canonicalizeWhatsAppPhoneE164,
  buildCanonicalPhoneVariants,
} from "@/lib/whatsapp-canonical-phone";
import { buildBrazilPhoneVariants, sanitizePhoneDigits } from "@/lib/phone-match";

export function normalizeOmnichannelChannelBucket(raw?: string | null): string {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return "whatsapp";
  if (s.includes("instagram") || s === "ig") return "instagram";
  if (s.includes("messenger") || s === "fb_messenger") return "messenger";
  if (s.includes("meta_ads") || s.includes("google_ads") || s.includes("ads")) return "ads";
  if (s.includes("email")) return "email";
  if (s.includes("whatsapp") || s === "wa") return "whatsapp";
  return "site";
}

export function isPlaceholderLeadEmail(raw?: string | null): boolean {
  const e = String(raw || "").trim().toLowerCase();
  return (
    !e ||
    !e.includes("@") ||
    e.endsWith("@sem-email.waesy.local") ||
    e.endsWith("@whatsapp.waesy") ||
    e.endsWith("@instagram.waesy") ||
    e.endsWith("@messenger.waesy")
  );
}

function isIgnorableMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = String((err as any).code || "");
  const msg = String((err as any).message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    code === "42703" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table")
  );
}

export async function mergeOmnichannelLeadsServer(
  supabase: any,
  params: {
    storeId: string;
    actorId: string;
    sourceLeadId: string;
    targetLeadId: string;
  },
) {
  const { storeId, actorId, sourceLeadId, targetLeadId } = params;
  if (sourceLeadId === targetLeadId) {
    throw new Error("Selecione um lead diferente para mesclar.");
  }

  const [{ data: sourceLead, error: srcErr }, { data: targetLead, error: tgtErr }] =
    await Promise.all([
      supabase
        .from("leads_crm")
        .select("*")
        .eq("id", sourceLeadId)
        .eq("store_id", storeId)
        .maybeSingle(),
      supabase
        .from("leads_crm")
        .select("*")
        .eq("id", targetLeadId)
        .eq("store_id", storeId)
        .maybeSingle(),
    ]);

  if (srcErr || tgtErr) {
    throw new Error(srcErr?.message || tgtErr?.message || "Erro ao buscar leads para mesclagem.");
  }
  if (!sourceLead?.id || !targetLead?.id) {
    throw new Error("Um ou ambos os leads não foram encontrados nesta loja.");
  }

  const nowIso = new Date().toISOString();
  const srcCf = (
    sourceLead.custom_fields && typeof sourceLead.custom_fields === "object"
      ? sourceLead.custom_fields
      : {}
  ) as Record<string, any>;
  const tgtCf = (
    targetLead.custom_fields && typeof targetLead.custom_fields === "object"
      ? targetLead.custom_fields
      : {}
  ) as Record<string, any>;

  const mergedChannels = Array.from(
    new Set(
      [
        ...(Array.isArray(tgtCf.channels_linked) ? tgtCf.channels_linked : []),
        ...(Array.isArray(srcCf.channels_linked) ? srcCf.channels_linked : []),
        targetLead.source,
        sourceLead.source,
      ]
        .map((c) => normalizeOmnichannelChannelBucket(c))
        .filter(Boolean),
    ),
  );

  const mergedTags = Array.from(
    new Set([
      ...(Array.isArray(targetLead.tags) ? targetLead.tags : []),
      ...(Array.isArray(sourceLead.tags) ? sourceLead.tags : []),
    ]),
  );

  const mergedNotes = [
    String(targetLead.notes || "").trim(),
    String(sourceLead.notes || "").trim()
      ? `[Mesclado de ${sourceLead.full_name || sourceLead.id} (${sourceLead.source || "canal"})]: ${String(sourceLead.notes).trim()}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n---\n\n");

  const mergedCf = {
    ...srcCf,
    ...tgtCf,
    channels_linked: mergedChannels,
    ...(tgtCf.instagram_scoped_id || srcCf.instagram_scoped_id
      ? { instagram_scoped_id: tgtCf.instagram_scoped_id || srcCf.instagram_scoped_id }
      : {}),
    ...(tgtCf.instagram_username || srcCf.instagram_username
      ? { instagram_username: tgtCf.instagram_username || srcCf.instagram_username }
      : {}),
    ...(tgtCf.messenger_psid || srcCf.messenger_psid
      ? { messenger_psid: tgtCf.messenger_psid || srcCf.messenger_psid }
      : {}),
    ...(tgtCf.lid_jid || srcCf.lid_jid ? { lid_jid: tgtCf.lid_jid || srcCf.lid_jid } : {}),
    ...(tgtCf.avatar_url || srcCf.avatar_url
      ? { avatar_url: tgtCf.avatar_url || srcCf.avatar_url }
      : {}),
  };

  const targetRealEmail = !isPlaceholderLeadEmail(targetLead.email)
    ? targetLead.email
    : !isPlaceholderLeadEmail(sourceLead.email)
      ? sourceLead.email
      : targetLead.email;

  const chosenPhone = targetLead.phone || sourceLead.phone || null;
  const canonicalDigits = canonicalizeWhatsAppPhoneDigits(chosenPhone);
  const canonicalE164 = canonicalizeWhatsAppPhoneE164(chosenPhone);

  const mergedValueCents = Math.max(
    Number(targetLead.estimated_value_cents || 0),
    Number(sourceLead.estimated_value_cents || 0),
  );

  const targetPatch: Record<string, any> = {
    full_name:
      targetLead.full_name && !/^\+?\d+$/.test(String(targetLead.full_name).trim())
        ? targetLead.full_name
        : sourceLead.full_name || targetLead.full_name,
    phone: canonicalE164 || chosenPhone,
    ...(canonicalDigits
      ? { phone_normalized_digits: canonicalDigits, canonical_phone_key: canonicalDigits }
      : {}),
    email: targetRealEmail,
    customer_id: targetLead.customer_id || sourceLead.customer_id || null,
    ...(mergedValueCents > 0 ? { estimated_value_cents: mergedValueCents } : {}),
    tags: mergedTags,
    notes: mergedNotes || null,
    custom_fields: mergedCf,
    updated_at: nowIso,
  };

  const { error: tgtUpdErr } = await supabase
    .from("leads_crm")
    .update(targetPatch)
    .eq("id", targetLeadId)
    .eq("store_id", storeId);

  if (tgtUpdErr) {
    throw new Error(`Falha ao atualizar lead destino: ${tgtUpdErr.message}`);
  }

  // Rebind de tabelas vinculadas respeitando isolamento de tenant
  const tenantScopedLeadTables = [
    "chat_threads",
    "lead_activities",
    "quotes",
    "lead_passengers",
    "lead_reminders",
    "lead_meetings",
    "contracts",
    "travel_contracts",
    "travel_proposals",
    "tourism_trips",
    "store_app_client_tokens",
    "customer_documents",
    "commercial_invoices",
  ] as const;

  for (const tbl of tenantScopedLeadTables) {
    const { error: fkErr } = await supabase
      .from(tbl)
      .update({ lead_id: targetLeadId })
      .eq("store_id", storeId)
      .eq("lead_id", sourceLeadId);
    if (fkErr && !isIgnorableMissingTableError(fkErr)) {
      throw new Error(`Falha ao transferir vínculos de ${tbl}: ${fkErr.message}`);
    }
  }

  const emailRebindIds = Array.from(
    new Set([sourceLeadId, sourceLead.customer_id].filter((id): id is string => Boolean(id))),
  );
  const targetEmailOwnerId = targetLead.customer_id || targetLeadId;
  if (emailRebindIds.length > 0 && targetEmailOwnerId) {
    const { error: emailRebindErr } = await supabase
      .from("corporate_email_threads")
      .update({ customer_id: targetEmailOwnerId })
      .eq("store_id", storeId)
      .in("customer_id", emailRebindIds);
    if (emailRebindErr && !isIgnorableMissingTableError(emailRebindErr)) {
      throw new Error(`Falha ao transferir threads de e-mail: ${emailRebindErr.message}`);
    }
  }

  if (sourceLead.customer_id && targetPatch.customer_id && sourceLead.customer_id !== targetPatch.customer_id) {
    const { error: custEmailRebindErr } = await supabase
      .from("corporate_email_threads")
      .update({ customer_id: targetPatch.customer_id })
      .eq("store_id", storeId)
      .eq("customer_id", sourceLead.customer_id);
    if (custEmailRebindErr && !isIgnorableMissingTableError(custEmailRebindErr)) {
      throw new Error(`Falha ao transferir threads de e-mail do cliente: ${custEmailRebindErr.message}`);
    }
  }

  const { error: srcArchErr } = await supabase
    .from("leads_crm")
    .update({
      status: "archived",
      pipeline_stage: "archived",
      custom_fields: {
        ...srcCf,
        kanban_stage_key: "archived",
        kanban_stage_purpose: "archived",
        merged_into_lead_id: targetLeadId,
        archived_reason: `Mesclado ao lead ${targetLeadId}`,
        archived_at: nowIso,
      },
      updated_at: nowIso,
    })
    .eq("id", sourceLeadId)
    .eq("store_id", storeId);

  if (srcArchErr) {
    throw new Error(`Falha ao arquivar lead duplicado: ${srcArchErr.message}`);
  }

  const { error: actErr } = await supabase.from("lead_activities").insert({
    lead_id: targetLeadId,
    store_id: storeId,
    author_id: actorId,
    type: "merge",
    content: `Lead ${sourceLead.full_name || sourceLeadId} (${sourceLead.source || "canal"}) mesclado e vinculado.`,
  });
  if (actErr && !isIgnorableMissingTableError(actErr)) {
    console.warn("[omnichannel-lead-merge] Aviso ao registrar lead_activities:", actErr.message);
  }

  const { data: rpcCustomerId, error: rpcErr } = await (supabase.rpc as any)("deduplicate_and_link_lead_to_customer", {
    p_lead_id: targetLeadId,
    p_store_id: storeId,
  });
  if (rpcErr && !isIgnorableMissingTableError(rpcErr)) {
    console.warn("[omnichannel-lead-merge] Aviso na RPC deduplicate_and_link_lead_to_customer:", rpcErr.message);
  }

  const resolvedCustomerId = rpcCustomerId ? String(rpcCustomerId) : (targetPatch.customer_id || null);
  if (resolvedCustomerId) {
    const { error: threadCustErr } = await supabase
      .from("chat_threads")
      .update({ crm_customer_id: resolvedCustomerId, updated_at: nowIso })
      .eq("store_id", storeId)
      .eq("lead_id", targetLeadId);
    if (threadCustErr && !isIgnorableMissingTableError(threadCustErr)) {
      console.warn("[omnichannel-lead-merge] Aviso ao sincronizar crm_customer_id em chat_threads:", threadCustErr.message);
    }

    // Propagar atualização de estágio de compra / persona para customers_crm após mesclagem
    try {
      const { computeDeterministicPersona } = await import("@/lib/crm/persona-intelligence-engine");
      const { data: custRow } = await supabase
        .from("customers_crm")
        .select("total_orders, total_spent_cents, last_order_at, last_nps_score, referrals_converted_count, channel, behavioral_profile")
        .eq("id", resolvedCustomerId)
        .eq("store_id", storeId)
        .maybeSingle();
      if (custRow) {
        const persona = computeDeterministicPersona({
          leads: [{ status: String(targetLead.status || "new"), estimatedValueCents: targetLead.estimated_value_cents || null, createdAt: nowIso }],
          customer: {
            totalOrders: custRow.total_orders,
            totalSpentCents: custRow.total_spent_cents,
            lastOrderAt: custRow.last_order_at,
            lastNpsScore: custRow.last_nps_score,
            referralsConvertedCount: custRow.referrals_converted_count,
            channel: custRow.channel,
          },
        });
        const prevBeh = (custRow.behavioral_profile && typeof custRow.behavioral_profile === "object" ? custRow.behavioral_profile : {}) as Record<string, any>;
        await supabase
          .from("customers_crm")
          .update({
            behavioral_profile: {
              ...prevBeh,
              buying_stage: persona.buyingStage,
              intent: persona.intent,
              propensity_score: persona.propensityScore,
              signals_used: persona.signalsUsed,
              next_best_action: persona.nextBestAction,
              synced_at: nowIso,
            },
            updated_at: nowIso,
          })
          .eq("id", resolvedCustomerId)
          .eq("store_id", storeId);
      }
    } catch (personaErr: any) {
      console.warn("[omnichannel-lead-merge] Aviso ao propagar persona pós-merge:", personaErr?.message || personaErr);
    }
  }

  return { success: true, targetLeadId, sourceLeadId, customerId: resolvedCustomerId };
}

export async function updateAndDeduplicateLeadContactServer(
  supabase: any,
  params: {
    storeId: string;
    actorId: string;
    leadId: string;
    fullName: string;
    phone?: string | null;
    email?: string | null;
    instagramUsername?: string | null;
    notes?: string | null;
    confirmMergeOnCollision?: boolean;
  },
) {
  const {
    storeId,
    actorId,
    leadId,
    fullName,
    phone,
    email,
    instagramUsername,
    notes,
    confirmMergeOnCollision = false,
  } = params;

  const cleanName = fullName.trim();
  const canonicalDigits = canonicalizeWhatsAppPhoneDigits(phone);
  const canonicalE164 = canonicalizeWhatsAppPhoneE164(phone);
  const cleanEmail =
    email && email.trim().includes("@") && !isPlaceholderLeadEmail(email)
      ? email.trim().toLowerCase()
      : null;
  const cleanIg = instagramUsername
    ? instagramUsername.trim().replace(/^@+/, "").toLowerCase()
    : null;

  const { data: currentLead, error: curErr } = await supabase
    .from("leads_crm")
    .select("id, customer_id, custom_fields, email")
    .eq("id", leadId)
    .eq("store_id", storeId)
    .maybeSingle();

  if (curErr || !currentLead?.id) {
    throw new Error("Lead não encontrado.");
  }

  const collisionOr: string[] = [];
  if (canonicalDigits) {
    const phoneDigitVariants = Array.from(
      new Set(
        [
          canonicalDigits,
          ...buildBrazilPhoneVariants(canonicalE164 || canonicalDigits).map((v) => sanitizePhoneDigits(v)),
          ...buildCanonicalPhoneVariants(canonicalE164 || canonicalDigits).map((v) => sanitizePhoneDigits(v)),
        ].filter((d) => d.length >= 8),
      ),
    );
    for (const dv of phoneDigitVariants.slice(0, 6)) {
      collisionOr.push(`canonical_phone_key.eq.${dv}`);
      collisionOr.push(`phone_normalized_digits.eq.${dv}`);
    }
  }
  if (cleanEmail) collisionOr.push(`email.eq.${cleanEmail}`);
  if (cleanIg) collisionOr.push(`custom_fields->>instagram_username.eq.${cleanIg}`);

  if (collisionOr.length > 0) {
    const { data: conflicts, error: confErr } = await supabase
      .from("leads_crm")
      .select("id, full_name, phone, email, source, status, custom_fields")
      .eq("store_id", storeId)
      .neq("id", leadId)
      .not("status", "in", "(won,closed,lost,archived,ignored,disqualified,converted)")
      .or(collisionOr.join(","))
      .limit(1);

    if (confErr) {
      throw new Error(`Erro ao verificar duplicidade: ${confErr.message}`);
    }

    const conflictingLead = (conflicts || [])[0] || null;
    if (conflictingLead?.id) {
      if (!confirmMergeOnCollision) {
        return {
          success: false,
          status: "collision_detected" as const,
          conflictingLead,
        };
      }
      await mergeOmnichannelLeadsServer(supabase, {
        storeId,
        actorId,
        sourceLeadId: leadId,
        targetLeadId: conflictingLead.id,
      });
      return {
        success: true,
        status: "merged" as const,
        leadId: conflictingLead.id,
      };
    }
  }

  const nowIso = new Date().toISOString();
  const prevCf = (
    currentLead.custom_fields && typeof currentLead.custom_fields === "object"
      ? currentLead.custom_fields
      : {}
  ) as Record<string, any>;

  const nextCf = {
    ...prevCf,
    ...(cleanIg ? { instagram_username: cleanIg } : {}),
  };

  const phoneWasExplicitlyCleared = phone !== undefined && !canonicalE164 && String(phone || "").trim() === "";
  const { error: updErr } = await supabase
    .from("leads_crm")
    .update({
      full_name: cleanName,
      ...(canonicalE164
        ? {
            phone: canonicalE164,
            phone_normalized_digits: canonicalDigits,
            canonical_phone_key: canonicalDigits,
          }
        : phoneWasExplicitlyCleared
          ? {
              phone: null,
              phone_normalized_digits: null,
              canonical_phone_key: null,
            }
          : {}),
      ...(cleanEmail ? { email: cleanEmail } : {}),
      ...(notes !== undefined ? { notes: notes?.trim() || null } : {}),
      custom_fields: nextCf,
      updated_at: nowIso,
    })
    .eq("id", leadId)
    .eq("store_id", storeId);

  if (updErr) {
    throw new Error(`Falha ao atualizar contato: ${updErr.message}`);
  }

  const { error: threadSyncErr } = await supabase
    .from("chat_threads")
    .update({
      guest_name: cleanName,
      ...(canonicalE164 ? { primary_phone_e164: canonicalE164 } : {}),
      updated_at: nowIso,
    })
    .eq("store_id", storeId)
    .eq("lead_id", leadId);
  if (threadSyncErr && !isIgnorableMissingTableError(threadSyncErr)) {
    console.warn("[omnichannel-lead-merge] Aviso ao sincronizar chat_threads:", threadSyncErr.message);
  }

  if (currentLead.customer_id) {
    const { error: custSyncErr } = await supabase
      .from("customers_crm")
      .update({
        full_name: cleanName,
        name: cleanName,
        ...(canonicalE164
          ? { phone: canonicalE164, canonical_phone_e164: canonicalE164 }
          : {}),
        ...(cleanEmail ? { email: cleanEmail } : {}),
        updated_at: nowIso,
      })
      .eq("id", currentLead.customer_id)
      .eq("store_id", storeId);
    if (custSyncErr && !isIgnorableMissingTableError(custSyncErr)) {
      console.warn("[omnichannel-lead-merge] Aviso ao sincronizar customers_crm:", custSyncErr.message);
    }
  }

  const { error: rpcSyncErr } = await (supabase.rpc as any)("deduplicate_and_link_lead_to_customer", {
    p_lead_id: leadId,
    p_store_id: storeId,
  });
  if (rpcSyncErr && !isIgnorableMissingTableError(rpcSyncErr)) {
    console.warn("[omnichannel-lead-merge] Aviso na RPC deduplicate_and_link_lead_to_customer:", rpcSyncErr.message);
  }

  return {
    success: true,
    status: "updated" as const,
    leadId,
  };
}
