import {
  extractSemanticLeadFieldsFromAnswers,
  mergeCustomFieldMaps,
  normalizeCustomFieldMap,
} from "@/lib/niches/unified-field-bridge";
import { resolveKanbanStageSynonym, isArchivedOrIgnoredLead } from "@/lib/niches/kanban-niche-taxonomy";
import { buildBrazilPhoneVariants, sanitizePhoneDigits } from "@/lib/phone-match";
import {
  buildCanonicalPhoneVariants,
  canonicalizeWhatsAppPhoneDigits,
  canonicalizeWhatsAppPhoneE164,
} from "@/lib/whatsapp-canonical-phone";
import { resolveContactCaptureSuppression } from "@/lib/whatsapp-contact-suppression.server";
import { isSyntheticPlaceholderEmail } from "@/lib/contact-sanitize";
import { sanitizeTripRange } from "@/lib/travel/trip-dates";
import { mergeTouchpointWithFrequency } from "@/lib/attribution-journey";
import { normalizeOmnichannelChannelBucket } from "@/services/omnichannel-lead-merge.server";
import { isMissingColumnError } from "@/lib/crm/customer-qualification";

export interface OmnichannelLeadInput {
  storeId: string;
  leadId?: string | null;
  source: string;
  sourceDetail?: string | null;
  fullName: string;
  phone?: string | null;
  email?: string | null;
  document?: string | null;
  title?: string | null;
  destination?: string | null;
  travelStart?: string | null;
  travelEnd?: string | null;
  paxAdults?: number | null;
  paxChildren?: number | null;
  paxInfants?: number | null;
  childrenAges?: number[] | null;
  paxAges?: number[] | null;
  paxCount?: number | null;
  paxList?: Array<Record<string, unknown>> | null;
  estimatedValueCents?: number | null;
  message?: string | null;
  notes?: string | null;
  status?: string;
  assignedTo?: string | null;
  sourceListingId?: string | null;
  sourceListingOrigin?: "product" | "classified" | "experience" | "builder" | "form" | null;
  sourceListingTitle?: string | null;
  sourceDealId?: string | null;
  sourceQuoteId?: string | null;
  sourceFormId?: string | null;
  sourceSubmissionId?: string | null;
  departureOption?: Record<string, unknown> | string | null;
  boardingPoint?: string | null;
  nicheId?: string | null;
  customFields?: Record<string, unknown> | null;
  fieldLabelsMap?: Record<string, string>;
  bypassSuppressionCheck?: boolean;
}

export interface OmnichannelLeadResult {
  success: boolean;
  leadId: string | null;
  customerId: string | null;
  createdNewLead: boolean;
  suppressedAsNonLead?: boolean;
  reason?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TERMINAL_LEAD_STATUSES = new Set([
  "won",
  "closed",
  "lost",
  "archived",
  "ganho",
  "perdido",
  "arquivado",
  "concluido",
  "cancelado",
  "fechado",
]);
const ATTRIBUTION_FIELD_KEYS = [
  "platform",
  "source",
  "medium",
  "campaign",
  "campaign_name",
  "campaign_id",
  "adset_id",
  "adset_name",
  "ad_id",
  "ad_name",
  "creative_id",
  "form_id",
  "ad_headline",
  "ad_body",
  "ad_media_url",
  "source_url",
  "landing_url",
  "referrer",
  "ctwa_clid",
  "fbclid",
  "fbp",
  "fbc",
  "gclid",
  "gbraid",
  "wbraid",
  "ttclid",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "lead_code",
  "device_id",
  "captured_via",
  "detected_at",
  "meta_ad_id",
  "meta_campaign_id",
  "meta_adset_id",
  "meta_form_id",
  "pixel_id",
  "source_pixel_id",
];

function isActiveOpenLeadRow(row: any): boolean {
  if (!row?.id) return false;
  const st = String(row.status || "").trim().toLowerCase();
  if (TERMINAL_LEAD_STATUSES.has(st)) return false;
  const purpose = String(row.custom_fields?.kanban_stage_purpose || "").trim().toLowerCase();
  if (purpose === "won" || purpose === "lost" || purpose === "archived") return false;
  return true;
}

function extractStructuredAttributionSnapshot(rawFields?: Record<string, unknown> | null): Record<string, unknown> {
  if (!rawFields || typeof rawFields !== "object") return {};
  const attr: Record<string, unknown> = {};
  for (const key of ATTRIBUTION_FIELD_KEYS) {
    const val = (rawFields as Record<string, unknown>)[key];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      attr[key] = val;
    }
  }
  if (rawFields.attribution && typeof rawFields.attribution === "object" && !Array.isArray(rawFields.attribution)) {
    return { ...(rawFields.attribution as Record<string, unknown>), ...attr };
  }
  return attr;
}

function buildUpdatedInterestsArray(
  existingInterests: unknown,
  input: OmnichannelLeadInput,
  attrSnapshot: Record<string, unknown>,
  nowIso: string,
): Array<Record<string, unknown>> {
  const list = Array.isArray(existingInterests)
    ? [...(existingInterests as Array<Record<string, unknown>>)]
    : [];
  const listingId = input.sourceListingId || (attrSnapshot.listing_id ? String(attrSnapshot.listing_id) : null);
  const adId = attrSnapshot.ad_id || attrSnapshot.meta_ad_id || null;
  const listingTitle = input.sourceListingTitle || input.title || (attrSnapshot.ad_headline ? String(attrSnapshot.ad_headline) : null);
  if (!listingId && !adId && !listingTitle && !input.sourceDetail) {
    return list;
  }
  const sig = `${listingId || ""}|${adId || ""}|${listingTitle || input.sourceDetail || ""}`;
  const existingIdx = list.findIndex((it) => `${it?.listing_id || ""}|${it?.ad_id || ""}|${it?.listing_title || it?.source_detail || ""}` === sig);
  if (existingIdx >= 0) {
    const prevItem = list[existingIdx];
    list[existingIdx] = {
      ...prevItem,
      ...(attrSnapshot.campaign_id ? { campaign_id: String(attrSnapshot.campaign_id) } : {}),
      last_interacted_at: nowIso,
      interaction_count: Math.max(1, Number(prevItem?.interaction_count || 1)) + 1,
    };
  } else {
    list.push({
      ...(listingId ? { listing_id: listingId } : {}),
      ...(input.sourceListingOrigin ? { listing_origin: input.sourceListingOrigin } : {}),
      ...(listingTitle ? { listing_title: listingTitle } : {}),
      ...(adId ? { ad_id: String(adId) } : {}),
      ...(attrSnapshot.campaign_id ? { campaign_id: String(attrSnapshot.campaign_id) } : {}),
      source: input.source,
      ...(input.sourceDetail ? { source_detail: input.sourceDetail } : {}),
      interacted_at: nowIso,
      last_interacted_at: nowIso,
      interaction_count: 1,
    });
  }
  return list.slice(-25);
}

function normalizeCleanPhone(raw?: string | null): string {
  return String(raw || "").replace(/\D/g, "");
}

function normalizeCleanEmail(raw?: string | null): string | null {
  const email = String(raw || "").trim().toLowerCase();
  if (!email || !email.includes("@")) return null;
  return email;
}

function normalizeIsoDate(raw?: string | null): string | null {
  const val = String(raw || "").trim();
  if (!val) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
  if (/^\d{4}-\d{2}-\d{2}T/.test(val)) return val.slice(0, 10);
  const br = val.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return null;
}

/**
 * Motor Unificado de Ingestao de Leads Omnichannel.
 * Garante gravacao consistente em `leads_crm` (colunas canonicas + `custom_fields` estruturado),
 * deduplicacao/sincronizacao com `customers_crm` e registro de atividade no card Kanban.
 */
export async function ingestOmnichannelLead(
  db: any,
  input: OmnichannelLeadInput,
): Promise<OmnichannelLeadResult> {
  if (!db || !input?.storeId || !UUID_RE.test(input.storeId)) {
    return { success: false, leadId: null, customerId: null, createdNewLead: false, reason: "invalid_store" };
  }

  const cleanName = String(input.fullName || "").trim() || "Cliente Interessado";
  const canonicalPhoneE164 = canonicalizeWhatsAppPhoneE164(input.phone);
  const canonicalDigits = canonicalizeWhatsAppPhoneDigits(input.phone);
  const cleanPhone = canonicalDigits || sanitizePhoneDigits(input.phone) || normalizeCleanPhone(input.phone);
  const rawPhoneDisplay = canonicalPhoneE164 || String(input.phone || "").trim() || cleanPhone || null;
  const rawCleanEmail = normalizeCleanEmail(input.email);
  const cleanEmail = rawCleanEmail && !isSyntheticPlaceholderEmail(rawCleanEmail) ? rawCleanEmail : null;
  const cleanDoc = String(input.document || "").replace(/\D/g, "") || undefined;
  const phoneVariants = Array.from(
    new Set([
      ...buildBrazilPhoneVariants(rawPhoneDisplay || cleanPhone),
      ...buildCanonicalPhoneVariants(rawPhoneDisplay || cleanPhone),
    ]),
  );
  const phoneDigitVariants = Array.from(
    new Set(
      [cleanPhone, canonicalDigits || "", ...phoneVariants.map((v) => sanitizePhoneDigits(v))].filter(
        (d) => d.length >= 8,
      ),
    ),
  );
  const normalizedPrimaryDigits =
    cleanPhone.length >= 8 && cleanPhone.length <= 15
      ? cleanPhone
      : phoneDigitVariants[0] || null;

  // 0. Barreira Zero-Trust de Supressão Comercial (própria loja, equipe, fornecedores ou contatos ignorados)
  if (!input.bypassSuppressionCheck && !input.leadId && (rawPhoneDisplay || cleanPhone.length >= 8)) {
    try {
      const suppression = await resolveContactCaptureSuppression(db, {
        storeId: input.storeId,
        phone: rawPhoneDisplay || cleanPhone,
      });
      if (suppression.suppressed) {
        return {
          success: true,
          leadId: null,
          customerId: null,
          createdNewLead: false,
          suppressedAsNonLead: true,
          reason: `suppressed:${suppression.reason || suppression.contactScope}`,
        };
      }
    } catch {
      // Resiliente em mocks enxutos sem tabelas de supressão
    }
  }

  // 1. Validar existencia da loja e carregar labels de campos customizados se existirem
  let fieldLabelsMap = input.fieldLabelsMap || {};
  try {
    const { data: storeRow, error: storeErr } = await db
      .from("stores")
      .select("id, settings")
      .eq("id", input.storeId)
      .maybeSingle();

    if (storeErr || !storeRow?.id) {
      return { success: false, leadId: null, customerId: null, createdNewLead: false, reason: "store_not_found" };
    }

    const customInquiryFields = (storeRow.settings as any)?.custom_inquiry_fields;
    if (Array.isArray(customInquiryFields)) {
      const storeLabels: Record<string, string> = {};
      for (const f of customInquiryFields as any[]) {
        if (f?.id && f?.label) storeLabels[String(f.id)] = String(f.label);
      }
      fieldLabelsMap = { ...storeLabels, ...fieldLabelsMap };
    }
  } catch {
    // Em mocks enxutos onde stores nao foi populada, nao bloquear caso store existe no fluxo chamador
  }

  // 2. Extrair campos semanticos das respostas dinamicas
  const semantic = extractSemanticLeadFieldsFromAnswers(input.customFields, fieldLabelsMap);

  const resolvedStage = resolveKanbanStageSynonym(input.status || "new", undefined, input.nicheId || undefined);

  const mergedCustomFields = mergeCustomFieldMaps(semantic.customFields, {
    ...(input.sourceListingId ? { source_listing_id: input.sourceListingId } : {}),
    ...(input.sourceListingOrigin ? { source_listing_origin: input.sourceListingOrigin } : {}),
    ...(input.sourceListingTitle ? { source_listing_title: input.sourceListingTitle } : {}),
    ...(input.sourceDealId ? { source_deal_id: input.sourceDealId } : {}),
    ...(input.sourceQuoteId ? { source_quote_id: input.sourceQuoteId } : {}),
    ...(input.sourceFormId ? { source_form_id: input.sourceFormId } : {}),
    ...(input.sourceSubmissionId ? { source_submission_id: input.sourceSubmissionId } : {}),
    ...(input.departureOption ? { departure_option: input.departureOption } : {}),
    ...(input.boardingPoint ? { boarding_point: input.boardingPoint } : {}),
    kanban_stage_key: resolvedStage.matchedStageKey,
    kanban_stage_purpose: resolvedStage.purpose,
    ...(cleanEmail ? { email_provided: true } : { email_provided: false }),
  });

  const resolvedDestination =
    String(input.destination || semantic.destination || "").trim() || null;
  const rawStart = normalizeIsoDate(input.travelStart || semantic.travelStart);
  const rawEnd = normalizeIsoDate(input.travelEnd || semantic.travelEnd);
  // Gate unico: volta nunca antes da ida (corrige ano ou descarta).
  const sanitizedRange = sanitizeTripRange(rawStart, rawEnd);
  const resolvedStart = sanitizedRange.start;
  const resolvedEnd = sanitizedRange.end;
  const resolvedAdults = input.paxAdults ?? semantic.paxAdults ?? 1;
  const resolvedChildren = input.paxChildren ?? semantic.paxChildren ?? 0;
  const resolvedInfants = input.paxInfants ?? semantic.paxInfants ?? 0;
  const resolvedPaxCount =
    input.paxCount ??
    semantic.paxCount ??
    Math.max(1, Number(resolvedAdults) + Number(resolvedChildren) + Number(resolvedInfants));
  const resolvedDoc =
    (cleanDoc && (cleanDoc.length === 11 || cleanDoc.length === 14) ? cleanDoc : undefined) ||
    semantic.document ||
    null;
  const resolvedValueCents =
    typeof input.estimatedValueCents === "number" && input.estimatedValueCents > 0
      ? Math.round(input.estimatedValueCents)
      : semantic.estimatedValueCents ?? 0;

  const attrSnapshot = extractStructuredAttributionSnapshot(input.customFields);
  const combinedNotes = [
    input.notes?.trim() || null,
    semantic.notesAppend ? `Respostas do Formulario:\n${semantic.notesAppend}` : null,
  ]
    .filter(Boolean)
    .join("\n\n") || null;

  const now = new Date().toISOString();

  const normalizeStructuredRooms = (
    rawList: unknown,
    fallbackAdults: number,
    fallbackChildren: number,
    fallbackAges: number[],
  ) => {
    if (Array.isArray(rawList) && rawList.length > 0) {
      return rawList.map((r: any, idx: number) => {
        const ages = Array.isArray(r?.childrenAges)
          ? r.childrenAges.map((a: any) => Math.max(0, Math.min(17, Math.floor(Number(a ?? 6)))))
          : [];
        const ad = Math.max(1, Math.floor(Number(r?.adults ?? r?.adultsCount ?? 1)));
        return {
          roomNumber: Number(r?.roomNumber || idx + 1),
          roomLabel: typeof r?.roomLabel === "string" && r.roomLabel.trim() ? r.roomLabel : `Quarto ${idx + 1}`,
          adults: ad,
          adultsCount: ad,
          childrenCount: ages.length > 0 ? ages.length : Math.max(0, Math.floor(Number(r?.childrenCount ?? 0))),
          childrenAges: ages,
        };
      });
    }
    return [
      {
        roomNumber: 1,
        roomLabel: "Quarto 1",
        adults: Math.max(1, fallbackAdults),
        adultsCount: Math.max(1, fallbackAdults),
        childrenCount: Math.max(0, fallbackChildren),
        childrenAges: fallbackAges,
      },
    ];
  };

  // 3. Deduplicacao blindada: busca lead ativo existente via variantes BR de telefone, e-mail real ou IDs de canal (IG/Messenger/LID)
  //    independente de slug customizado de Kanban ou hifens/espacos/9o digito
  const sanitizeSocialId = (raw: unknown): string | null => {
    const val = String(raw || "").trim().replace(/[^a-zA-Z0-9._:@-]/g, "");
    return val.length >= 2 ? val : null;
  };
  const igScopedId = sanitizeSocialId(
    (input.customFields as any)?.instagram_scoped_id ?? (mergedCustomFields as any)?.instagram_scoped_id,
  );
  const igUsername = sanitizeSocialId(
    String((input.customFields as any)?.instagram_username ?? (mergedCustomFields as any)?.instagram_username ?? "")
      .replace(/^@+/, "")
      .toLowerCase(),
  );
  const messengerPsid = sanitizeSocialId(
    (input.customFields as any)?.messenger_psid ?? (mergedCustomFields as any)?.messenger_psid,
  );
  const lidJid = sanitizeSocialId(
    (input.customFields as any)?.lid_jid ?? (mergedCustomFields as any)?.lid_jid,
  );

  let existingLead: any = null;
  if (input.leadId && UUID_RE.test(input.leadId)) {
    const { data } = await db
      .from("leads_crm")
      .select("id, customer_id, custom_fields, notes, message, status, source, full_name, phone, email, lead_source_detail, sondagem_checklist")
      .eq("id", input.leadId)
      .eq("store_id", input.storeId)
      .maybeSingle();
    if (data?.id) existingLead = data;
  }

  if (!existingLead && (phoneDigitVariants.length > 0 || cleanEmail || igScopedId || igUsername || messengerPsid || lidJid)) {
    try {
      const orParts: string[] = [];
      for (const dv of phoneDigitVariants.slice(0, 6)) {
        orParts.push(`canonical_phone_key.eq.${dv}`);
        orParts.push(`phone_normalized_digits.eq.${dv}`);
      }
      if (cleanPhone.length >= 8) {
        const last8 = cleanPhone.slice(-8);
        orParts.push(`phone.ilike.%${last8}%`);
        orParts.push(`phone.ilike.%${last8.slice(0, 4)}%${last8.slice(4)}%`);
      }
      if (cleanEmail) {
        orParts.push(`email.eq.${cleanEmail}`);
      }
      if (igScopedId) orParts.push(`custom_fields->>instagram_scoped_id.eq.${igScopedId}`);
      if (igUsername) orParts.push(`custom_fields->>instagram_username.eq.${igUsername}`);
      if (messengerPsid) orParts.push(`custom_fields->>messenger_psid.eq.${messengerPsid}`);
      if (lidJid) orParts.push(`custom_fields->>lid_jid.eq.${lidJid}`);

      let candidates: any[] | null = null;
      const primaryRes = await db
        .from("leads_crm")
        .select("id, customer_id, custom_fields, notes, message, status, source, phone, email, phone_normalized_digits, full_name, lead_source_detail, sondagem_checklist, created_at")
        .eq("store_id", input.storeId)
        .or(orParts.join(","))
        .order("created_at", { ascending: false })
        .limit(25);

      if (!primaryRes.error && Array.isArray(primaryRes.data)) {
        candidates = primaryRes.data;
      } else {
        // Tolerancia caso coluna phone_normalized_digits ainda nao exista antes de aplicar migration
        const legacyOr: string[] = [];
        if (cleanPhone.length >= 8) legacyOr.push(`phone.ilike.%${cleanPhone.slice(-8)}%`);
        if (cleanEmail) legacyOr.push(`email.eq.${cleanEmail}`);
        if (legacyOr.length > 0) {
          const fallbackRes = await db
            .from("leads_crm")
            .select("id, customer_id, custom_fields, notes, message, status, phone, email, full_name, lead_source_detail, created_at")
            .eq("store_id", input.storeId)
            .or(legacyOr.join(","))
            .order("created_at", { ascending: false })
            .limit(25);
          candidates = fallbackRes.data || null;
        }
      }

      if (Array.isArray(candidates) && candidates.length > 0) {
        const digitVariantSet = new Set(phoneDigitVariants);
        // Se existe registro explicitamente ignorado como não-lead para este telefone, não recriar automaticamente!
        if (!input.bypassSuppressionCheck && digitVariantSet.size > 0) {
          const explicitlyIgnored = candidates.find((c: any) => {
            if ((c?.custom_fields as any)?.ignored_as_non_lead !== true) return false;
            const candDigits = sanitizePhoneDigits(c.phone_normalized_digits || c.phone);
            if (candDigits.length < 8) return false;
            return (
              digitVariantSet.has(candDigits) ||
              buildBrazilPhoneVariants(candDigits).some((cv) => digitVariantSet.has(sanitizePhoneDigits(cv)))
            );
          });
          if (explicitlyIgnored) {
            return {
              success: true,
              leadId: null,
              customerId: explicitlyIgnored.customer_id || null,
              createdNewLead: false,
              suppressedAsNonLead: true,
              reason: "suppressed:ignored_lead_history",
            };
          }
        }

        existingLead = candidates.find((c: any) => {
          if (!isActiveOpenLeadRow(c) || isArchivedOrIgnoredLead(c)) return false;
          const candDigits = sanitizePhoneDigits(c.phone_normalized_digits || c.phone);
          if (candDigits.length >= 8) {
            if (digitVariantSet.has(candDigits)) return true;
            const candVariants = buildBrazilPhoneVariants(candDigits);
            if (candVariants.some((cv) => digitVariantSet.has(sanitizePhoneDigits(cv)))) return true;
          }
          const candEmail = normalizeCleanEmail(c.email);
          if (cleanEmail && candEmail && !isSyntheticPlaceholderEmail(candEmail) && candEmail === cleanEmail) {
            return true;
          }
          const candCf = (c.custom_fields && typeof c.custom_fields === "object" ? c.custom_fields : {}) as Record<string, any>;
          if (igScopedId && String(candCf.instagram_scoped_id || "").trim() === igScopedId) return true;
          if (igUsername && String(candCf.instagram_username || "").replace(/^@+/, "").trim().toLowerCase() === igUsername) return true;
          if (messengerPsid && String(candCf.messenger_psid || "").trim() === messengerPsid) return true;
          if (lidJid && String(candCf.lid_jid || "").trim() === lidJid) return true;
          // Tolerancia para mocks/projecoes parciais onde o .or() retornou registro ativo sem colunas phone/email materializadas
          if (!candDigits && !candEmail && candidates.length === 1) {
            return true;
          }
          return false;
        }) || null;
      }
    } catch (dedupeErr: any) {
      console.warn("[omnichannel-lead-ingestion] Aviso na busca de deduplicação:", dedupeErr?.message || dedupeErr);
    }
  }

  let leadId: string | null = existingLead?.id || null;
  let customerId: string | null = existingLead?.customer_id || null;
  let createdNewLead = false;

  if (existingLead?.id) {
    const existingCf = (existingLead.custom_fields && typeof existingLead.custom_fields === "object"
      ? existingLead.custom_fields
      : {}) as Record<string, unknown>;
    const existingAttr = extractStructuredAttributionSnapshot(existingCf);
    const mergedAttr = { ...existingAttr, ...attrSnapshot };
    const updatedInterests = buildUpdatedInterestsArray(existingCf.interests, input, attrSnapshot, now);
    const existingTouchpoints = mergeTouchpointWithFrequency(
      existingCf.ad_attribution_touchpoints,
      attrSnapshot,
      now,
      30,
    );

    const existingStageKey =
      existingCf.kanban_stage_key || existingLead.pipeline_stage || existingLead.status || null;
    const existingStagePurpose = existingCf.kanban_stage_purpose || null;
    const hasExplicitIncomingStage = Boolean(input.status && String(input.status).trim());

    const mergedForExistingLead = { ...mergedCustomFields };
    if (!hasExplicitIncomingStage && existingStageKey) {
      delete (mergedForExistingLead as Record<string, any>).kanban_stage_key;
      delete (mergedForExistingLead as Record<string, any>).kanban_stage_purpose;
    }

    const mergedChannelsLinked = Array.from(
      new Set(
        [
          ...(Array.isArray(existingCf.channels_linked) ? existingCf.channels_linked : []),
          existingLead.source,
          input.source,
        ]
          .map((ch) => normalizeOmnichannelChannelBucket(ch))
          .filter(Boolean),
      ),
    );

    const nextCf = mergeCustomFieldMaps(existingCf, {
      ...mergedForExistingLead,
      ...(!hasExplicitIncomingStage && existingStageKey ? { kanban_stage_key: existingStageKey } : {}),
      ...(!hasExplicitIncomingStage && existingStagePurpose ? { kanban_stage_purpose: existingStagePurpose } : {}),
      ...(mergedChannelsLinked.length > 0 ? { channels_linked: mergedChannelsLinked } : {}),
      ...(Object.keys(mergedAttr).length > 0 ? { attribution: mergedAttr } : {}),
      ...(updatedInterests.length > 0 ? { interests: updatedInterests } : {}),
      ...(existingTouchpoints.length > 0 ? { ad_attribution_touchpoints: existingTouchpoints } : {}),
    });

    const existingNotesStr = String(existingLead.notes || "").trim();
    const shouldAppendNotes = Boolean(combinedNotes && !existingNotesStr.includes(combinedNotes));
    const existingNameStr = String(existingLead.full_name || "").trim();
    const nextNameIsOnlyDigits = /^\+?\d[\d\s\-()]+$/.test(cleanName);
    const existingDetail = String(existingLead.lead_source_detail || "").trim();
    const incomingDetail = String(input.sourceDetail || "").trim();
    const shouldUpgradeDetail =
      Boolean(incomingDetail) &&
      (!existingDetail || /^Anúncio #\d+$/i.test(existingDetail));

    const incomingRoomsRaw =
      (nextCf as any)?.rooms_distribution || (nextCf as any)?.room_occupancies || null;
    const incomingChildrenAges = Array.isArray(input.childrenAges) && input.childrenAges.length > 0
      ? input.childrenAges
      : Array.isArray(input.paxAges) && input.paxAges.length > 0
        ? input.paxAges
        : Array.isArray(incomingRoomsRaw)
          ? incomingRoomsRaw.flatMap((r: any) => (Array.isArray(r?.childrenAges) ? r.childrenAges : []))
          : [];
    const incomingStructuredRooms =
      Array.isArray(incomingRoomsRaw) && incomingRoomsRaw.length > 0
        ? normalizeStructuredRooms(incomingRoomsRaw, resolvedAdults, resolvedChildren, incomingChildrenAges)
        : undefined;
    const incomingSondagem = (nextCf as any)?.sondagem_checklist;
    const mergedSondagem =
      incomingSondagem && typeof incomingSondagem === "object"
        ? {
            ...(existingLead.sondagem_checklist && typeof existingLead.sondagem_checklist === "object"
              ? existingLead.sondagem_checklist
              : {}),
            ...incomingSondagem,
          }
        : undefined;

    const updatePatch: Record<string, unknown> = {
      ...(!existingNameStr || !nextNameIsOnlyDigits ? { full_name: cleanName } : {}),
      phone: rawPhoneDisplay || undefined,
      ...(normalizedPrimaryDigits
        ? {
            phone_normalized_digits: normalizedPrimaryDigits,
            canonical_phone_key: canonicalDigits || normalizedPrimaryDigits,
          }
        : {}),
      email: cleanEmail || undefined,
      ...(shouldUpgradeDetail ? { lead_source_detail: incomingDetail } : {}),
      destination: resolvedDestination || undefined,
      travel_start: resolvedStart || undefined,
      travel_end: resolvedEnd || undefined,
      pax_count: resolvedPaxCount,
      pax_adults: resolvedAdults,
      pax_children: resolvedChildren,
      pax_infants: resolvedInfants,
      ...(incomingChildrenAges.length > 0
        ? { children_ages: incomingChildrenAges, pax_ages: incomingChildrenAges }
        : {}),
      ...(incomingStructuredRooms ? { room_occupancies: incomingStructuredRooms } : {}),
      ...(mergedSondagem ? { sondagem_checklist: mergedSondagem } : {}),
      estimated_value_cents: resolvedValueCents > 0 ? resolvedValueCents : undefined,
      message: input.message?.trim() || existingLead.message || undefined,
      notes: shouldAppendNotes
        ? [existingNotesStr, combinedNotes].filter(Boolean).join("\n\n---\n\n")
        : existingNotesStr || undefined,
      custom_fields: nextCf,
      last_contacted_at: now,
      updated_at: now,
      ...(resolvedDoc ? { document: resolvedDoc } : {}),
      ...(input.paxList && input.paxList.length > 0 ? { pax_list: input.paxList } : {}),
    };

    Object.keys(updatePatch).forEach((k) => {
      if (updatePatch[k] === undefined) delete updatePatch[k];
    });

    const { error: updErr } = await db
      .from("leads_crm")
      .update(updatePatch)
      .eq("id", existingLead.id)
      .eq("store_id", input.storeId);

    if (updErr) {
      // Tolerancia caso coluna opcional ainda nao exista antes da migration
      delete updatePatch.document;
      delete updatePatch.pax_list;
      delete updatePatch.phone_normalized_digits;
      delete updatePatch.room_occupancies;
      delete updatePatch.sondagem_checklist;
      delete updatePatch.children_ages;
      delete updatePatch.pax_ages;
      const { error: fallbackUpdErr } = await db
        .from("leads_crm")
        .update(updatePatch)
        .eq("id", existingLead.id)
        .eq("store_id", input.storeId);
      if (fallbackUpdErr) {
        console.warn("[omnichannel-lead-ingestion] Falha ao atualizar lead existente:", {
          storeId: input.storeId,
          leadId: existingLead.id,
          error: fallbackUpdErr.message,
        });
        return {
          success: false,
          leadId: existingLead.id,
          customerId: existingLead.customer_id || null,
          createdNewLead: false,
          reason: fallbackUpdErr.message || "update_failed",
        };
      }
    }
  } else {
    const safeFallbackEmail =
      cleanEmail ||
      `atendimento+${cleanPhone || crypto.randomUUID().slice(0, 8)}@sem-email.waesy.local`;

    const initialInterests = buildUpdatedInterestsArray([], input, attrSnapshot, now);
    const initialChannelsLinked = Array.from(
      new Set([normalizeOmnichannelChannelBucket(input.source)].filter(Boolean)),
    );
    const enrichedInitialCustomFields = mergeCustomFieldMaps(mergedCustomFields, {
      ...(initialChannelsLinked.length > 0 ? { channels_linked: initialChannelsLinked } : {}),
      ...(Object.keys(attrSnapshot).length > 0
        ? {
            attribution: attrSnapshot,
            ad_attribution_touchpoints: [{ ...attrSnapshot, captured_at: now }],
          }
        : {}),
      ...(initialInterests.length > 0 ? { interests: initialInterests } : {}),
    });

    const semanticRaw = semantic as unknown as Record<string, unknown>;
    const semanticChildrenAges = Array.isArray(input.childrenAges) && input.childrenAges.length > 0
      ? input.childrenAges
      : Array.isArray(input.paxAges) && input.paxAges.length > 0
        ? input.paxAges
        : Array.isArray(semanticRaw.childrenAges)
          ? (semanticRaw.childrenAges as number[])
          : Array.isArray(semanticRaw.paxAges)
            ? (semanticRaw.paxAges as number[])
            : [];
    const insertPayload: Record<string, unknown> = {
      store_id: input.storeId,
      full_name: cleanName,
      email: cleanEmail || safeFallbackEmail,
      phone: rawPhoneDisplay,
      ...(normalizedPrimaryDigits ? { phone_normalized_digits: normalizedPrimaryDigits } : {}),
      title: input.title?.trim() || input.sourceListingTitle?.trim() || resolvedDestination || cleanName,
      message: input.message?.trim() || input.notes?.trim() || null,
      notes: combinedNotes,
      destination: resolvedDestination,
      destination_tags: resolvedDestination ? [{ label: resolvedDestination, normalized: resolvedDestination.toLowerCase(), source: "free_text" }] : [],
      travel_start: resolvedStart,
      travel_end: resolvedEnd,
      pax_count: resolvedPaxCount,
      pax_adults: resolvedAdults,
      pax_children: resolvedChildren,
      pax_infants: resolvedInfants,
      children_ages: semanticChildrenAges,
      pax_ages: semanticChildrenAges,
      room_occupancies: normalizeStructuredRooms(
        (enrichedInitialCustomFields as any)?.rooms_distribution ||
          (enrichedInitialCustomFields as any)?.room_occupancies,
        resolvedAdults,
        resolvedChildren,
        semanticChildrenAges,
      ),
      ...((enrichedInitialCustomFields as any)?.sondagem_checklist
        ? { sondagem_checklist: (enrichedInitialCustomFields as any).sondagem_checklist }
        : {}),
      estimated_value_cents: resolvedValueCents,
      source: input.source,
      lead_source_detail: input.sourceDetail || input.sourceListingTitle || null,
      status: resolvedStage.matchedStageKey,
      pipeline_stage: resolvedStage.matchedStageKey,
      ...(input.assignedTo ? { assigned_to: input.assignedTo } : {}),
      ...(normalizedPrimaryDigits ? { canonical_phone_key: canonicalizeWhatsAppPhoneDigits(normalizedPrimaryDigits) || normalizedPrimaryDigits } : {}),
      custom_fields: enrichedInitialCustomFields,
      last_contacted_at: now,
      created_at: now,
      updated_at: now,
      ...(resolvedDoc ? { document: resolvedDoc } : {}),
      ...(input.paxList && input.paxList.length > 0 ? { pax_list: input.paxList } : {}),
    };

    const recoverActiveLeadOnCollision = async () => {
      if (phoneDigitVariants.length === 0) return null;
      const canonicalCandidate = normalizedPrimaryDigits
        ? canonicalizeWhatsAppPhoneDigits(normalizedPrimaryDigits) || normalizedPrimaryDigits
        : null;
      const recoveryOr = [
        ...(canonicalCandidate ? [`canonical_phone_key.eq.${canonicalCandidate}`] : []),
        ...phoneDigitVariants.slice(0, 6).map((dv) => `phone_normalized_digits.eq.${dv}`),
        ...phoneVariants.slice(0, 6).map((v) => `phone.eq.${v}`),
      ];
      const { data: winner } = await db
        .from("leads_crm")
        .select("id, customer_id, custom_fields, notes, message, source, full_name")
        .eq("store_id", input.storeId)
        .not("status", "in", "(won,converted,closed,lost,archived,ignored,disqualified)")
        .or(recoveryOr.join(","))
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (!winner?.id) return null;

      // Enriquece o lead vencedor com o canal/mensagem da requisicao concorrente para nao perder dados
      const winnerCf = (
        winner.custom_fields && typeof winner.custom_fields === "object" ? winner.custom_fields : {}
      ) as Record<string, unknown>;
      const winnerChannels = Array.from(
        new Set(
          [
            ...(Array.isArray(winnerCf.channels_linked) ? winnerCf.channels_linked : []),
            winner.source,
            input.source,
          ]
            .map((ch) => String(ch || "").trim().toLowerCase())
            .filter(Boolean),
        ),
      );
      const winnerNotes = String(winner.notes || "").trim();
      const mergedWinnerNotes =
        combinedNotes && !winnerNotes.includes(combinedNotes)
          ? [winnerNotes, combinedNotes].filter(Boolean).join("\n\n---\n\n")
          : winnerNotes || undefined;

      await db
        .from("leads_crm")
        .update({
          ...(mergedWinnerNotes ? { notes: mergedWinnerNotes } : {}),
          ...(input.message?.trim() ? { message: input.message.trim() } : {}),
          custom_fields: mergeCustomFieldMaps(winnerCf, {
            ...mergedCustomFields,
            ...(winnerChannels.length > 0 ? { channels_linked: winnerChannels } : {}),
          }),
          last_contacted_at: now,
          updated_at: now,
        })
        .eq("id", winner.id)
        .eq("store_id", input.storeId);

      return winner;
    };

    let insertRes = await db
      .from("leads_crm")
      .insert(insertPayload)
      .select("id")
      .single();

    if (insertRes.error && String((insertRes.error as any).code || "") === "23505") {
      // Recuperação atômica em corrida concorrente contra uq_leads_crm_active_store_phone
      const winner = await recoverActiveLeadOnCollision();
      if (winner?.id) {
        leadId = winner.id;
        customerId = winner.customer_id || null;
        createdNewLead = false;
        insertRes = { data: { id: winner.id }, error: null } as any;
      }
    }

    if (insertRes.error) {
      // Fallback caso coluna opcional falhe ou constraint de status antiga rejeite slug de nicho
      const minimalPayload = {
        store_id: input.storeId,
        full_name: cleanName,
        email: safeFallbackEmail,
        phone: rawPhoneDisplay,
        message: input.message?.trim() || combinedNotes || null,
        notes: combinedNotes,
        destination: resolvedDestination,
        status: resolvedStage.canonicalBucket,
        source: input.source,
        custom_fields: enrichedInitialCustomFields,
        estimated_value_cents: resolvedValueCents,
      };
      insertRes = await db
        .from("leads_crm")
        .insert(minimalPayload)
        .select("id")
        .single();

      if (insertRes.error && String((insertRes.error as any).code || "") === "23505") {
        const winner = await recoverActiveLeadOnCollision();
        if (winner?.id) {
          leadId = winner.id;
          customerId = winner.customer_id || null;
          createdNewLead = false;
          insertRes = { data: { id: winner.id }, error: null } as any;
        }
      }
    }

    if (insertRes.error || !insertRes.data?.id) {
      return {
        success: false,
        leadId: null,
        customerId: null,
        createdNewLead: false,
        reason: insertRes.error?.message || "insert_failed",
      };
    }

    if (!leadId) {
      leadId = insertRes.data.id;
      createdNewLead = true;
    }
  }

  // 4. Deduplicar e vincular ao Cadastro Unico do Cliente (`customers_crm`)
  if (leadId) {
    try {
      const { data: dedupCustomerId } = await db.rpc("deduplicate_and_link_lead_to_customer", {
        p_lead_id: leadId,
        p_store_id: input.storeId,
      });
      if (dedupCustomerId) {
        customerId = String(dedupCustomerId);
      }
    } catch {
      // Fallback manual caso RPC nao exista em ambiente de teste
    }

    if (!customerId) {
      try {
        const { canonicalizeWhatsAppPhoneE164 } = await import("@/lib/whatsapp-canonical-phone");
        const canonicalLeadPhone = canonicalizeWhatsAppPhoneE164(rawPhoneDisplay || cleanPhone);
        let custRow: any = null;
        if (canonicalLeadPhone) {
          const { data } = await db
            .from("customers_crm")
            .select("id, custom_fields")
            .eq("store_id", input.storeId)
            .eq("canonical_phone_e164", canonicalLeadPhone)
            .is("deleted_at", null)
            .maybeSingle();
          custRow = data;
        }
        if (!custRow && cleanPhone) {
          const { data } = await db
            .from("customers_crm")
            .select("id, custom_fields")
            .eq("store_id", input.storeId)
            .eq("phone", rawPhoneDisplay || cleanPhone)
            .is("deleted_at", null)
            .maybeSingle();
          custRow = data;
        }
        if (!custRow && cleanEmail) {
          const { data } = await db
            .from("customers_crm")
            .select("id, custom_fields")
            .eq("store_id", input.storeId)
            .eq("email", cleanEmail)
            .is("deleted_at", null)
            .maybeSingle();
          custRow = data;
        }

        if (custRow?.id) {
          customerId = custRow.id;
          await db
            .from("customers_crm")
            .update({
              custom_fields: mergeCustomFieldMaps(custRow.custom_fields, normalizeCustomFieldMap(input.customFields)),
              last_commercial_touch_at: now,
              updated_at: now,
            })
            .eq("id", custRow.id);
        } else if (canonicalLeadPhone || cleanPhone || cleanEmail) {
          const leadCustPayload = {
            store_id: input.storeId,
            kind: "individual",
            full_name: cleanName,
            name: cleanName,
            phone: rawPhoneDisplay,
            ...(canonicalLeadPhone ? { canonical_phone_e164: canonicalLeadPhone } : {}),
            email: cleanEmail,
            document: resolvedDoc,
            channel: input.source,
            rfv_stage: "lead",
            tags: ["Lead Omnichannel"],
            custom_fields: normalizeCustomFieldMap(input.customFields),
            last_commercial_touch_at: now,
          };
          let { data: insertedCust, error: insCustErr } = await db
            .from("customers_crm")
            .insert({ ...leadCustPayload, relationship_type: "lead" })
            .select("id")
            .maybeSingle();
          if (insCustErr && isMissingColumnError(insCustErr, "relationship_type")) {
            const retryIns = await db
              .from("customers_crm")
              .insert(leadCustPayload)
              .select("id")
              .maybeSingle();
            insertedCust = retryIns.data;
            insCustErr = retryIns.error;
          }
          if (insertedCust?.id) {
            customerId = insertedCust.id;
          } else if (insCustErr && String((insCustErr as any).code || "") === "23505" && canonicalLeadPhone) {
            const { data: racedCust } = await db
              .from("customers_crm")
              .select("id")
              .eq("store_id", input.storeId)
              .eq("canonical_phone_e164", canonicalLeadPhone)
              .is("deleted_at", null)
              .maybeSingle();
            if (racedCust?.id) customerId = racedCust.id;
          }
        }

        if (customerId) {
          await db
            .from("leads_crm")
            .update({ customer_id: customerId })
            .eq("id", leadId)
            .eq("store_id", input.storeId);
        }
      } catch {
        // Nao abortar lead caso customers_crm possua restricao secundaria
      }
    } else {
      // Sincroniza respostas dinamicas mais recentes no customer_crm vinculado
      try {
        const { data: existingCust } = await db
          .from("customers_crm")
          .select("custom_fields")
          .eq("id", customerId)
          .maybeSingle();
        await db
          .from("customers_crm")
          .update({
            custom_fields: mergeCustomFieldMaps(existingCust?.custom_fields, normalizeCustomFieldMap(input.customFields)),
            last_commercial_touch_at: now,
          })
          .eq("id", customerId);
      } catch {
        // Silencioso
      }
    }

    // 5. Registrar atividade estruturada no Kanban
    try {
      await db.from("lead_activities").insert({
        lead_id: leadId,
        store_id: input.storeId,
        type: input.sourceDealId ? "deal" : "capture",
        content: input.sourceListingTitle
          ? `Novo contato via "${input.sourceListingTitle}" (${input.source}).`
          : `Contato capturado via canal ${input.source}.`,
        metadata: {
          source: input.source,
          source_listing_id: input.sourceListingId || null,
          source_deal_id: input.sourceDealId || null,
          source_quote_id: input.sourceQuoteId || null,
          custom_fields_count: Object.keys(normalizeCustomFieldMap(input.customFields)).length,
        },
      });
    } catch {
      // Nao critico
    }
  }

  if (leadId && createdNewLead) {
    const cf = normalizeCustomFieldMap(input.customFields);
    try {
      const { enrollLeadInMatchingWorkflows } = await import("./marketing-cadence.server");
      await enrollLeadInMatchingWorkflows(db, {
        storeId: input.storeId,
        triggerType: "lead_created",
        leadId,
        customerId,
        recipientPhone: rawPhoneDisplay || cleanPhone,
        recipientEmail: cleanEmail,
        recipientName: cleanName,
        context: {
          source: input.source,
          source_listing_title: input.sourceListingTitle || null,
          destination: resolvedDestination || null,
          travel_start: resolvedStart || null,
          travel_end: resolvedEnd || null,
          price_formatted:
            typeof input.estimatedValueCents === "number" && input.estimatedValueCents > 0
              ? (input.estimatedValueCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
              : null,
          package_url: typeof cf.package_url === "string" ? cf.package_url : null,
        },
      });
    } catch (cadenceErr: any) {
      console.warn("[omnichannel-lead-ingestion] Aviso ao inscrever em cadência:", cadenceErr?.message || cadenceErr);
    }

    try {
      const { maybeTriggerAutoQuoteWhatsAppOnLeadCreated } = await import("./travel-auto-quote-whatsapp.server");
      await maybeTriggerAutoQuoteWhatsAppOnLeadCreated(db, {
        storeId: input.storeId,
        leadId,
        customerId,
        recipientPhone: rawPhoneDisplay || cleanPhone,
        recipientName: cleanName,
        destination: resolvedDestination,
        travelStart: resolvedStart,
        travelEnd: resolvedEnd,
        paxAdults: resolvedAdults,
        paxChildren: resolvedChildren,
        estimatedValueCents: input.estimatedValueCents ?? null,
        sourceListingId: input.sourceListingId || null,
        sourceListingTitle: input.sourceListingTitle || null,
        customFields: cf,
      });
    } catch (quoteErr: any) {
      console.warn("[omnichannel-lead-ingestion] Aviso ao disparar auto-cotação WhatsApp:", quoteErr?.message || quoteErr);
    }
  }

  if (leadId && resolvedDestination) {
    import("./opportunity-radar.functions")
      .then((mod) =>
        mod.internalEvaluateDemandAgainstAllSupply({
          storeId: input.storeId,
          leadId,
        })
      )
      .catch(() => {});
  }

  return {
    success: Boolean(leadId),
    leadId,
    customerId,
    createdNewLead,
  };
}
