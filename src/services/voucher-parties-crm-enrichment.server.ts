/**
 * voucher-parties-crm-enrichment.server.ts — Enriquecimento Tenant-Scoped
 * de Contratantes e Passageiros via customers_crm e trip_passengers da própria agência.
 */

import type { getServerClient } from "@/lib/supabase";
import {
  cleanDigits,
  cleanDisplayPersonName,
  formatCpfCnpj,
  formatPhoneBr,
  normalizePersonName,
  sanitizeEmail,
  type CrmPersonRecord,
  type ExcludedStoreIdentity,
  type ReconcilableContractor,
} from "@/lib/travel/voucher-parties-reconciler";
import { isMissingColumnError } from "@/lib/crm/customer-qualification";

type SupabaseServerClient = ReturnType<typeof getServerClient>;

function sanitizePostgrestFilterTerm(value: string): string {
  return value.replace(/[,()%*"'\\]/g, " ").replace(/\s+/g, " ").trim();
}

export async function fetchStoreExclusionIdentity(
  supabase: SupabaseServerClient,
  storeId: string | null | undefined,
): Promise<ExcludedStoreIdentity | null> {
  if (!storeId) return null;
  try {
    const { data: storeRow } = await supabase
      .from("stores")
      .select("name, cnpj, email, phone")
      .eq("id", storeId)
      .maybeSingle();

    if (!storeRow) return null;
    return {
      name: storeRow.name || null,
      cnpj: storeRow.cnpj || null,
      email: storeRow.email || null,
      phone: storeRow.phone || null,
    };
  } catch {
    return null;
  }
}

/**
 * Consulta registros da PRÓPRIA agência (`store_id`) em `customers_crm` e `trip_passengers`
 * para preencher lacunas de CPF, RG, telefone, e-mail, nascimento e endereço de contratantes
 * e passageiros identificados pelo OCR.
 */
export async function fetchTenantCrmMatchesForParties(params: {
  supabase: SupabaseServerClient;
  storeId: string | null | undefined;
  names: string[];
  documents?: string[];
}): Promise<CrmPersonRecord[]> {
  const { supabase, storeId, names, documents = [] } = params;
  if (!storeId) return [];

  const cleanNames = Array.from(
    new Set(
      names
        .map((n) => sanitizePostgrestFilterTerm(cleanDisplayPersonName(n)))
        .filter((n) => n.length >= 3),
    ),
  ).slice(0, 20);

  const cleanDocs = Array.from(
    new Set(
      documents
        .map((d) => cleanDigits(d))
        .filter((d) => d.length === 11 || d.length === 14),
    ),
  ).slice(0, 20);

  if (cleanNames.length === 0 && cleanDocs.length === 0) {
    return [];
  }

  // Monta cláusulas OR seguras por primeiro nome + último sobrenome e por CPF/CNPJ
  const crmOrClauses: string[] = [];
  const paxOrClauses: string[] = [];

  for (const doc of cleanDocs) {
    const formatted = formatCpfCnpj(doc, { strictMod11: false });
    crmOrClauses.push(`document.ilike.%${doc}%`);
    paxOrClauses.push(`document.ilike.%${doc}%`);
    if (formatted) {
      crmOrClauses.push(`document.ilike.%${formatted}%`);
      paxOrClauses.push(`document.ilike.%${formatted}%`);
    }
  }

  for (const name of cleanNames) {
    const parts = name.split(" ").filter((p) => p.length >= 2);
    if (parts.length >= 2) {
      const pattern = `${parts[0]}%${parts[parts.length - 1]}`;
      crmOrClauses.push(`full_name.ilike.%${pattern}%`);
      paxOrClauses.push(`full_name.ilike.%${pattern}%`);
    } else if (parts.length === 1 && parts[0].length >= 4) {
      crmOrClauses.push(`full_name.ilike.%${parts[0]}%`);
      paxOrClauses.push(`full_name.ilike.%${parts[0]}%`);
    }
  }

  const results: CrmPersonRecord[] = [];

  try {
    const [crmRes, paxRes] = await Promise.all([
      crmOrClauses.length > 0
        ? supabase
            .from("customers_crm")
            .select("id, full_name, legal_name, document, email, phone, address, city, state, custom_fields")
            .eq("store_id", storeId)
            .is("deleted_at", null)
            .or(crmOrClauses.slice(0, 40).join(","))
            .limit(60)
        : Promise.resolve({ data: [] as any[], error: null }),
      paxOrClauses.length > 0
        ? supabase
            .from("trip_passengers")
            .select("id, full_name, document_type, document, birth_date, email, phone, documents_metadata")
            .eq("store_id", storeId)
            .or(paxOrClauses.slice(0, 40).join(","))
            .order("updated_at", { ascending: false })
            .limit(80)
        : Promise.resolve({ data: [] as any[], error: null }),
    ]);

    for (const row of crmRes.data || []) {
      const cf = (row as any).custom_fields && typeof (row as any).custom_fields === "object" ? (row as any).custom_fields : {};
      results.push({
        id: row.id,
        full_name: row.full_name || row.legal_name || null,
        legal_name: row.legal_name || null,
        document: row.document || cf.cpf || cf.document || null,
        rg: cf.rg || null,
        birth_date: cf.birth_date || cf.data_nascimento || null,
        phone: row.phone || null,
        email: row.email || null,
        address: row.address || cf.endereco || null,
        city: row.city || null,
        state: row.state || null,
        source: "customers_crm",
      });
    }

    for (const row of paxRes.data || []) {
      const meta =
        (row as any).documents_metadata && typeof (row as any).documents_metadata === "object"
          ? (row as any).documents_metadata
          : {};
      const cpfDoc =
        meta.cpf ||
        (row.document_type === "cpf" ? row.document : formatCpfCnpj(row.document, { strictMod11: true }));
      const rgDoc = meta.rg || (row.document_type === "rg" ? row.document : null);
      results.push({
        id: row.id,
        full_name: row.full_name || null,
        document: cpfDoc || null,
        rg: rgDoc || null,
        birth_date: row.birth_date || null,
        phone: row.phone || null,
        email: row.email || null,
        address: meta.address || null,
        source: "trip_passengers",
      });
    }
  } catch (err) {
    console.warn("[voucher-parties-crm-enrichment] Falha não-bloqueante ao consultar CRM/histórico:", err);
  }

  return results;
}

/**
 * Sincronização não-bloqueante de contratantes revisados com `customers_crm` da agência.
 * Nunca sobrescreve dados existentes no CRM — apenas preenche lacunas ou cadastra
 * novos contratantes quando houver nome completo + ao menos um identificador (CPF, telefone ou e-mail).
 */
export async function syncContractorsToCrmServer(params: {
  supabase: SupabaseServerClient;
  storeId: string;
  contractors: ReconcilableContractor[];
}): Promise<void> {
  const { supabase, storeId, contractors } = params;
  if (!storeId || !Array.isArray(contractors) || contractors.length === 0) return;

  for (const contractor of contractors) {
    try {
      const cleanName = cleanDisplayPersonName(contractor.name);
      if (!cleanName || cleanName.length < 3) continue;

      const formattedCpf = formatCpfCnpj(contractor.cpf, { strictMod11: false });
      const cpfDigits = cleanDigits(formattedCpf);
      const formattedPhone = formatPhoneBr(contractor.phone);
      const cleanEmail = sanitizeEmail(contractor.email);
      if (!formattedCpf && !formattedPhone && !cleanEmail) continue;

      let existing: any = null;
      if (contractor.crm_customer_id) {
        const { data } = await supabase
          .from("customers_crm")
          .select("id, full_name, document, phone, email, address")
          .eq("store_id", storeId)
          .eq("id", contractor.crm_customer_id)
          .is("deleted_at", null)
          .maybeSingle();
        existing = data;
      }

      if (!existing && cpfDigits.length >= 11) {
        const { data } = await supabase
          .from("customers_crm")
          .select("id, full_name, document, phone, email, address")
          .eq("store_id", storeId)
          .is("deleted_at", null)
          .or(`document.eq.${cpfDigits},document.eq.${formattedCpf}`)
          .limit(1)
          .maybeSingle();
        existing = data;
      }

      if (!existing) {
        const safeName = sanitizePostgrestFilterTerm(cleanName);
        if (safeName.length >= 4) {
          const { data: byName } = await supabase
            .from("customers_crm")
            .select("id, full_name, document, phone, email, address")
            .eq("store_id", storeId)
            .is("deleted_at", null)
            .ilike("full_name", safeName)
            .limit(2);
          if (Array.isArray(byName) && byName.length === 1) {
            const normTarget = normalizePersonName(cleanName);
            if (normalizePersonName(byName[0].full_name) === normTarget) {
              existing = byName[0];
            }
          }
        }
      }

      if (existing?.id) {
        const patch: Record<string, unknown> = {};
        if (!existing.document && formattedCpf) patch.document = formattedCpf;
        if (!existing.phone && formattedPhone) patch.phone = formattedPhone;
        if (!existing.email && cleanEmail) patch.email = cleanEmail;
        if (!existing.address && contractor.address?.trim()) patch.address = contractor.address.trim();

        if (Object.keys(patch).length > 0) {
          patch.updated_at = new Date().toISOString();
          const { error: updErr } = await supabase
            .from("customers_crm")
            .update({ ...patch, relationship_type: "customer" })
            .eq("id", existing.id)
            .eq("store_id", storeId);
          if (updErr && isMissingColumnError(updErr, "relationship_type")) {
            await supabase
              .from("customers_crm")
              .update(patch)
              .eq("id", existing.id)
              .eq("store_id", storeId);
          }
        }
      } else {
        const contractorInsert = {
          store_id: storeId,
          kind: cpfDigits.length === 14 ? "company" : "individual",
          full_name: cleanName,
          document: formattedCpf || null,
          phone: formattedPhone || null,
          email: cleanEmail || null,
          address: contractor.address?.trim() || null,
          channel: "tourism_voucher_ocr",
          status: "active",
          tags: ["turismo", "contratante"],
          custom_fields: { customer_origin: "voucher_contractor" },
        };
        const { error: insErr } = await supabase
          .from("customers_crm")
          .insert({ ...contractorInsert, relationship_type: "customer" });
        if (insErr && isMissingColumnError(insErr, "relationship_type")) {
          await supabase.from("customers_crm").insert(contractorInsert);
        }
      }
    } catch (err) {
      console.warn("[voucher-parties-crm-enrichment] Aviso ao sincronizar contratante no CRM:", err);
    }
  }
}
