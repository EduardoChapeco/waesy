import { createHash } from "node:crypto";
import { buildBrazilPhoneVariants, sanitizePhoneDigits } from "@/lib/phone-match";
import {
  buildCanonicalPhoneVariants,
  canonicalizeWhatsAppPhoneDigits,
  canonicalizeWhatsAppPhoneE164,
} from "@/lib/whatsapp-canonical-phone";
import { isContactScopeSuppressed, type WhatsAppContactScope } from "@/lib/whatsapp-contact-scope";

const STAFF_SUPPRESSION_ROLES = [
  "owner",
  "admin",
  "manager",
  "seller",
  "agent",
  "attendant",
  "operator",
  "staff",
  "viewer",
  "finance",
  "support",
  "coordinator",
  "member",
] as const;

export interface ContactCaptureSuppressionResult {
  suppressed: boolean;
  reason:
    | "contact_scope"
    | "explicit_flag"
    | "staff_directory_phone"
    | "store_own_phone"
    | "commercial_ignore_list"
    | null;
  contactScope: WhatsAppContactScope;
  internalRoleLabel: string | null;
}

export interface ProtectedStorePhoneEntry {
  phoneE164: string;
  canonicalDigits: string;
  label: string;
  source: "store_channel" | "store_profile" | "team_member" | "manual_ignore";
  scope: WhatsAppContactScope;
}

function buildAllNormalizedDigitVariants(rawPhone?: string | null): Set<string> {
  const out = new Set<string>();
  const clean = sanitizePhoneDigits(rawPhone);
  if (clean.length >= 8) out.add(clean);
  const canonical = canonicalizeWhatsAppPhoneDigits(rawPhone);
  if (canonical && canonical.length >= 8) out.add(canonical);
  for (const v of buildBrazilPhoneVariants(rawPhone)) {
    const d = sanitizePhoneDigits(v);
    if (d.length >= 8) out.add(d);
  }
  for (const v of buildCanonicalPhoneVariants(rawPhone)) {
    const d = sanitizePhoneDigits(v);
    if (d.length >= 8) out.add(d);
  }
  return out;
}

function phonesOverlap(targetVariants: Set<string>, candidateRaw?: string | null): boolean {
  const candidateDigits = sanitizePhoneDigits(candidateRaw);
  if (candidateDigits.length < 8) return false;
  if (targetVariants.has(candidateDigits)) return true;
  const candidateCanonical = canonicalizeWhatsAppPhoneDigits(candidateRaw);
  if (candidateCanonical && targetVariants.has(candidateCanonical)) return true;
  for (const v of buildBrazilPhoneVariants(candidateDigits)) {
    const d = sanitizePhoneDigits(v);
    if (d.length >= 8 && targetVariants.has(d)) return true;
  }
  return false;
}

export async function upsertStoreCommercialIgnorePhone(
  db: any,
  storeId: string,
  rawPhone: string | null | undefined,
  entry: {
    scope: WhatsAppContactScope;
    label?: string | null;
    reason?: string | null;
    actorId?: string | null;
  },
): Promise<{ saved: boolean; canonicalDigits: string | null }> {
  const canonicalDigits = canonicalizeWhatsAppPhoneDigits(rawPhone) || sanitizePhoneDigits(rawPhone);
  if (!storeId || !canonicalDigits || canonicalDigits.length < 8) {
    return { saved: false, canonicalDigits: null };
  }
  try {
    const { data: storeRow } = await db
      .from("stores")
      .select("id, settings")
      .eq("id", storeId)
      .maybeSingle();
    const settings =
      storeRow?.settings && typeof storeRow.settings === "object"
        ? { ...(storeRow.settings as Record<string, any>) }
        : {};
    const existingMap =
      settings.commercial_ignored_phones && typeof settings.commercial_ignored_phones === "object"
        ? { ...(settings.commercial_ignored_phones as Record<string, any>) }
        : {};
    existingMap[canonicalDigits] = {
      phone_e164: canonicalizeWhatsAppPhoneE164(rawPhone) || `+${canonicalDigits}`,
      scope: entry.scope,
      label: entry.label || null,
      reason: entry.reason || null,
      ignored_by: entry.actorId || null,
      ignored_at: new Date().toISOString(),
    };
    settings.commercial_ignored_phones = existingMap;
    await db.from("stores").update({ settings }).eq("id", storeId);
    return { saved: true, canonicalDigits };
  } catch {
    return { saved: false, canonicalDigits };
  }
}

export async function removeStoreCommercialIgnorePhone(
  db: any,
  storeId: string,
  rawPhone: string | null | undefined,
): Promise<boolean> {
  const variants = buildAllNormalizedDigitVariants(rawPhone);
  if (!storeId || variants.size === 0) return false;
  try {
    const { data: storeRow } = await db
      .from("stores")
      .select("id, settings")
      .eq("id", storeId)
      .maybeSingle();
    const settings =
      storeRow?.settings && typeof storeRow.settings === "object"
        ? { ...(storeRow.settings as Record<string, any>) }
        : {};
    const existingMap =
      settings.commercial_ignored_phones && typeof settings.commercial_ignored_phones === "object"
        ? { ...(settings.commercial_ignored_phones as Record<string, any>) }
        : null;
    if (!existingMap) return false;
    let changed = false;
    for (const key of Object.keys(existingMap)) {
      if (phonesOverlap(variants, key) || phonesOverlap(variants, existingMap[key]?.phone_e164)) {
        delete existingMap[key];
        changed = true;
      }
    }
    if (!changed) return false;
    settings.commercial_ignored_phones = existingMap;
    await db.from("stores").update({ settings }).eq("id", storeId);
    return true;
  } catch {
    return false;
  }
}

export async function listStoreProtectedTeamPhones(
  db: any,
  storeId: string,
): Promise<ProtectedStorePhoneEntry[]> {
  const entries: ProtectedStorePhoneEntry[] = [];
  const seenDigits = new Set<string>();
  const pushEntry = (
    rawPhone: string | null | undefined,
    label: string,
    source: ProtectedStorePhoneEntry["source"],
    scope: WhatsAppContactScope,
  ) => {
    const canonicalDigits = canonicalizeWhatsAppPhoneDigits(rawPhone) || sanitizePhoneDigits(rawPhone);
    if (!canonicalDigits || canonicalDigits.length < 8 || seenDigits.has(canonicalDigits)) return;
    seenDigits.add(canonicalDigits);
    entries.push({
      phoneE164: canonicalizeWhatsAppPhoneE164(rawPhone) || `+${canonicalDigits}`,
      canonicalDigits,
      label,
      source,
      scope,
    });
  };

  try {
    const [storeRes, instRes, staffRes] = await Promise.all([
      db
        .from("stores")
        .select("id, name, phone, context_profile_id, settings")
        .eq("id", storeId)
        .maybeSingle(),
      db
        .from("whatsapp_channel_instances")
        .select("id, display_name, display_phone_number, public_config")
        .eq("store_id", storeId)
        .limit(50),
      db
        .from("workspace_members")
        .select("role, profile_id")
        .eq("store_id", storeId)
        .in("role", [...STAFF_SUPPRESSION_ROLES])
        .limit(150),
    ]);

    const storeRow = storeRes?.data as any;
    if (storeRow) {
      const sSettings = (storeRow.settings && typeof storeRow.settings === "object" ? storeRow.settings : {}) as Record<string, any>;
      pushEntry(storeRow.phone, `${storeRow.name || "Loja"} (Telefone Principal)`, "store_profile", "internal_team");
      pushEntry(sSettings.whatsapp, `${storeRow.name || "Loja"} (WhatsApp Oficial)`, "store_profile", "internal_team");
      pushEntry(sSettings.contactWhatsapp, `${storeRow.name || "Loja"} (WhatsApp Contato)`, "store_profile", "internal_team");
      if (sSettings.commercial_ignored_phones && typeof sSettings.commercial_ignored_phones === "object") {
        for (const [k, val] of Object.entries(sSettings.commercial_ignored_phones as Record<string, any>)) {
          pushEntry(
            val?.phone_e164 || k,
            val?.label || val?.reason || "Contato Ignorado Manualmente",
            "manual_ignore",
            (val?.scope as WhatsAppContactScope) || "ignored",
          );
        }
      }
    }

    for (const inst of (instRes?.data as any[]) || []) {
      const cfg = (inst?.public_config && typeof inst.public_config === "object" ? inst.public_config : {}) as Record<string, any>;
      const instLabel = `Canal WhatsApp (${inst?.display_name || "Próprio"})`;
      pushEntry(inst?.display_phone_number, instLabel, "store_channel", "internal_team");
      pushEntry(cfg.phone_number, instLabel, "store_channel", "internal_team");
      pushEntry(cfg.owner_phone, instLabel, "store_channel", "internal_team");
    }

    const staffList = Array.isArray(staffRes?.data) ? staffRes.data : [];
    const profileIds = Array.from(
      new Set(
        [
          ...(storeRow?.context_profile_id ? [String(storeRow.context_profile_id)] : []),
          ...staffList.map((m: any) => String(m?.profile_id || "").trim()),
        ].filter(Boolean),
      ),
    );
    if (profileIds.length > 0) {
      const { data: profiles } = await db
        .from("profiles")
        .select("id, full_name, phone")
        .in("id", profileIds);
      const roleByProfile = new Map<string, string>();
      for (const m of staffList) {
        if (m?.profile_id) roleByProfile.set(String(m.profile_id), String(m.role || "equipe"));
      }
      for (const p of (profiles as any[]) || []) {
        const roleLabel = roleByProfile.get(String(p.id)) || "owner";
        pushEntry(
          p?.phone,
          p?.full_name ? `${p.full_name} (${roleLabel})` : `Equipe (${roleLabel})`,
          "team_member",
          "internal_team",
        );
      }
    }
  } catch {
    // Resiliente em ambientes de teste enxutos
  }

  return entries;
}

/**
 * Avalia de forma centralizada e Zero-Trust se um contato WhatsApp deve ter captura de CRM
 * (`leads_crm`, `whatsapp_lead_conversions`) e disparo de Meta CAPI bloqueados.
 * Contatos internos, números da própria loja/instâncias, equipe, fornecedores ou ignorados
 * continuam operando normalmente no inbox de chat sem poluir o funil comercial nem os pixels.
 */
export async function resolveContactCaptureSuppression(
  db: any,
  input: {
    storeId: string;
    identityId?: string | null;
    phone?: string | null;
    groupJid?: string | null;
    threadMeta?: Record<string, any> | null;
    identityRow?: {
      contact_scope?: string | null;
      suppress_lead_capture?: boolean | null;
      internal_role_label?: string | null;
      metadata?: Record<string, any> | null;
    } | null;
  },
): Promise<ContactCaptureSuppressionResult> {
  const tMeta = input.threadMeta && typeof input.threadMeta === "object" ? input.threadMeta : {};
  const metaScope = typeof tMeta.contact_scope === "string" ? tMeta.contact_scope : null;
  const metaSuppress = tMeta.suppress_lead_capture === true;

  if (isContactScopeSuppressed(metaScope, metaSuppress)) {
    return {
      suppressed: true,
      reason: metaScope && metaScope !== "lead" ? "contact_scope" : "explicit_flag",
      contactScope: (metaScope as WhatsAppContactScope) || "ignored",
      internalRoleLabel: typeof tMeta.internal_role_label === "string" ? tMeta.internal_role_label : null,
    };
  }

  const effectiveGroupJid = String(input.groupJid || tMeta.group_jid || "").trim();
  if (effectiveGroupJid && effectiveGroupJid.endsWith("@g.us")) {
    try {
      const { data: grpRow } = await db
        .from("whatsapp_groups_directory")
        .select("group_role, silence_lead_capture, subject")
        .eq("store_id", input.storeId)
        .eq("group_jid", effectiveGroupJid)
        .maybeSingle();
      if (grpRow && (grpRow.group_role === "internal_team" || grpRow.silence_lead_capture === true)) {
        const groupSubject = (grpRow as any).subject as string | undefined;
        return {
          suppressed: true,
          reason: "explicit_flag",
          contactScope: "internal_team",
          internalRoleLabel: groupSubject ? `Grupo Interno (${groupSubject})` : "Grupo Interno",
        };
      }
    } catch {
      // Resiliente se tabela de grupos não estiver populada
    }
  }

  let identity = input.identityRow || null;
  if (!identity && input.identityId) {
    try {
      const { data } = await db
        .from("whatsapp_contact_identities")
        .select("contact_scope, suppress_lead_capture, internal_role_label, metadata")
        .eq("id", input.identityId)
        .eq("store_id", input.storeId)
        .maybeSingle();
      identity = data;
    } catch {
      try {
        const { data } = await db
          .from("whatsapp_contact_identities")
          .select("metadata")
          .eq("id", input.identityId)
          .eq("store_id", input.storeId)
          .maybeSingle();
        identity = data;
      } catch {
        identity = null;
      }
    }
  }

  if (identity) {
    const idMeta = identity.metadata && typeof identity.metadata === "object" ? identity.metadata : {};
    const effectiveScope = identity.contact_scope || (typeof idMeta.contact_scope === "string" ? idMeta.contact_scope : "lead");
    const effectiveFlag = Boolean(identity.suppress_lead_capture || idMeta.suppress_lead_capture);
    if (isContactScopeSuppressed(effectiveScope, effectiveFlag)) {
      return {
        suppressed: true,
        reason: effectiveScope !== "lead" ? "contact_scope" : "explicit_flag",
        contactScope: effectiveScope as WhatsAppContactScope,
        internalRoleLabel: identity.internal_role_label || (typeof idMeta.internal_role_label === "string" ? idMeta.internal_role_label : null),
      };
    }
  }

  const targetVariants = buildAllNormalizedDigitVariants(input.phone);
  if (targetVariants.size > 0) {
    // 1. Verifica identidades suprimidas por variantes de telefone/hash em qualquer instância/provider da loja
    try {
      const phoneStrings = Array.from(
        new Set([
          ...buildBrazilPhoneVariants(input.phone),
          ...buildCanonicalPhoneVariants(input.phone),
        ]),
      ).filter(Boolean);
      const phoneHashes = phoneStrings.map((v) => createHash("sha256").update(v).digest("hex"));
      const orClauses = [
        ...phoneStrings.slice(0, 8).map((v) => `phone_e164.eq.${v}`),
        ...phoneHashes.slice(0, 8).map((h) => `phone_hash.eq.${h}`),
      ];
      if (orClauses.length > 0) {
        const { data: matchedIds } = await db
          .from("whatsapp_contact_identities")
          .select("contact_scope, suppress_lead_capture, internal_role_label, metadata")
          .eq("store_id", input.storeId)
          .or(orClauses.join(","))
          .limit(10);
        for (const row of (matchedIds as any[]) || []) {
          const idMeta = row?.metadata && typeof row.metadata === "object" ? row.metadata : {};
          const effectiveScope = row?.contact_scope || (typeof idMeta.contact_scope === "string" ? idMeta.contact_scope : "lead");
          const effectiveFlag = Boolean(row?.suppress_lead_capture || idMeta.suppress_lead_capture);
          if (isContactScopeSuppressed(effectiveScope, effectiveFlag)) {
            return {
              suppressed: true,
              reason: effectiveScope !== "lead" ? "contact_scope" : "explicit_flag",
              contactScope: effectiveScope as WhatsAppContactScope,
              internalRoleLabel:
                row?.internal_role_label || (typeof idMeta.internal_role_label === "string" ? idMeta.internal_role_label : null),
            };
          }
        }
      }
    } catch {
      // Fallback silencioso em mocks enxutos
    }

    // 2. Verifica números próprios da loja, instâncias WhatsApp conectadas e lista explícita commercial_ignored_phones
    try {
      const [{ data: storeRow }, { data: storeInstances }] = await Promise.all([
        db
          .from("stores")
          .select("id, name, phone, context_profile_id, settings")
          .eq("id", input.storeId)
          .maybeSingle(),
        db
          .from("whatsapp_channel_instances")
          .select("id, display_name, display_phone_number, public_config")
          .eq("store_id", input.storeId)
          .limit(50),
      ]);

      if (storeRow) {
        const sSettings = (storeRow.settings && typeof storeRow.settings === "object" ? storeRow.settings : {}) as Record<string, any>;
        const ignoreMap =
          sSettings.commercial_ignored_phones && typeof sSettings.commercial_ignored_phones === "object"
            ? (sSettings.commercial_ignored_phones as Record<string, any>)
            : null;
        if (ignoreMap) {
          for (const [k, entry] of Object.entries(ignoreMap)) {
            if (phonesOverlap(targetVariants, k) || phonesOverlap(targetVariants, entry?.phone_e164)) {
              return {
                suppressed: true,
                reason: "commercial_ignore_list",
                contactScope: (entry?.scope as WhatsAppContactScope) || "ignored",
                internalRoleLabel: entry?.label || entry?.reason || "Ignorado no Funil",
              };
            }
          }
        }

        if (
          phonesOverlap(targetVariants, storeRow.phone) ||
          phonesOverlap(targetVariants, sSettings.whatsapp) ||
          phonesOverlap(targetVariants, sSettings.contactWhatsapp)
        ) {
          return {
            suppressed: true,
            reason: "store_own_phone",
            contactScope: "internal_team",
            internalRoleLabel: `${storeRow.name || "Loja"} (Número Próprio)`,
          };
        }
      }

      for (const inst of (storeInstances as any[]) || []) {
        const cfg = (inst?.public_config && typeof inst.public_config === "object" ? inst.public_config : {}) as Record<string, any>;
        if (
          phonesOverlap(targetVariants, inst?.display_phone_number) ||
          phonesOverlap(targetVariants, cfg.phone_number) ||
          phonesOverlap(targetVariants, cfg.owner_phone)
        ) {
          return {
            suppressed: true,
            reason: "store_own_phone",
            contactScope: "internal_team",
            internalRoleLabel: `Canal Próprio (${inst?.display_name || "WhatsApp"})`,
          };
        }
      }
    } catch {
      // Sem bloquear fluxo principal caso tabela não esteja acessível
    }

    // 3. Verifica colaboradores ativos da loja (workspace_members staff + profiles.phone)
    try {
      const { data: staffMembers } = await db
        .from("workspace_members")
        .select("role, profile_id")
        .eq("store_id", input.storeId)
        .in("role", [...STAFF_SUPPRESSION_ROLES])
        .limit(150);

      const staffList = Array.isArray(staffMembers) ? staffMembers : [];
      const profileIds = Array.from(
        new Set(staffList.map((m: any) => String(m?.profile_id || "").trim()).filter(Boolean)),
      );

      if (profileIds.length > 0) {
        const { data: profileRows } = await db
          .from("profiles")
          .select("id, full_name, phone")
          .in("id", profileIds);

        const roleByProfile = new Map<string, string>();
        for (const m of staffList) {
          if (m?.profile_id) roleByProfile.set(String(m.profile_id), String(m.role || ""));
        }

        for (const prof of (profileRows as any[]) || []) {
          if (phonesOverlap(targetVariants, prof?.phone)) {
            const roleStr = roleByProfile.get(String(prof.id));
            return {
              suppressed: true,
              reason: "staff_directory_phone",
              contactScope: "internal_team",
              internalRoleLabel: prof?.full_name
                ? `${prof.full_name} (Equipe)`
                : roleStr
                ? `Equipe (${roleStr})`
                : "Equipe Interna",
            };
          }
        }
      }
    } catch {
      // Sem bloquear fluxo principal caso tabela não esteja acessível
    }
  }

  return {
    suppressed: false,
    reason: null,
    contactScope: "lead",
    internalRoleLabel: null,
  };
}
