/**
 * @fileoverview BFF DE COMPILACAO MULTI-NICHO DE CONTRATOS TABULARES
 *
 * Conecta Orcamentos (/workspace/orcamentos/$id), Propostas Turisticas (travel_proposals),
 * Leads Kanban (leads_crm + custom_fields + pax_list) e Templates Personalizaveis
 * ao motor unificado contracts + contract_versions + signature_envelopes.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { autoPositionSignatureFieldsFromContent } from "@/lib/contracts/contract-semantic-dictionary";
import { formatMoney } from "@/lib/money";
import { buildUnifiedTripIntelligence } from "@/lib/travel/destination-regulatory-intelligence";
import {
  compileContractDocument,
  type CompiledContractItemRow,
  type CompiledContractOutput,
  type CompiledContractPassengerRow,
  type CompiledContractItineraryRow,
  type CompiledContractInstallmentRow,
} from "@/lib/contracts/contract-compiler";
import {
  formatDynamicFieldLabel,
  formatFieldPrimitiveValue,
  getNicheContractBlueprint,
  normalizeCustomFieldMap,
} from "@/lib/niches/unified-field-bridge";

const SectionConfigSchema = z
  .object({
    showItemsTable: z.boolean().optional(),
    showSpecsTable: z.boolean().optional(),
    showItineraryTable: z.boolean().optional(),
    showPassengersTable: z.boolean().optional(),
    showFinancialTable: z.boolean().optional(),
    showCustomFieldsTable: z.boolean().optional(),
    includeLegalClauses: z.boolean().optional(),
  })
  .optional();

function mapBlueprintToDbContractCategory(
  contractCategory: string,
  nicheId: string,
): string {
  if (nicheId === "tourism") return "tourism";
  if (contractCategory === "vehicle_sale") return "vehicle_sale";
  if (contractCategory === "real_estate_rental") return "real_estate_rental";
  if (contractCategory === "service_agreement") return "service_agreement";
  return "general_deal";
}

function parseJsonSafe(raw: unknown): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) return raw as Record<string, any>;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
      } catch {
        return {};
      }
    }
  }
  return {};
}

async function computeSha256Hex(content: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function formatDatePtBrSafe(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = String(raw).trim();
  if (!trimmed) return "";
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) return trimmed;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  return trimmed;
}

function isGenericPendingPaymentText(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  if (!normalized) return true;
  return (
    normalized.startsWith("preferência pendente do cliente: não informada") ||
    normalized.startsWith("preferencia pendente do cliente: nao informada")
  );
}

function summarizeProposalPaymentOptions(pricing: Record<string, any> | null | undefined): string {
  if (!pricing || typeof pricing !== "object") return "";
  const parts: string[] = [];
  const paymentTerms = typeof pricing.payment_terms === "string" ? pricing.payment_terms.trim() : "";
  if (paymentTerms) parts.push(paymentTerms);

  const rawOptions = Array.isArray(pricing.installments_options) ? pricing.installments_options : [];
  const formattedOptions = rawOptions
    .map((opt: any) => {
      if (!opt || typeof opt !== "object") return "";
      const methodRaw = String(opt.method || opt.label || "").trim();
      const count = Number(opt.installments_count || 0);
      const instCents = Number(opt.installment_value_cents || 0);
      const totalCents = Number(opt.total_cents || 0);
      if (!methodRaw && count <= 0) return "";
      const methodLabel = methodRaw ? methodRaw.toUpperCase() : "PARCELADO";
      if (count > 1 && instCents > 0) {
        return `${methodLabel}: ${count}x de ${formatMoney(instCents)}`;
      }
      if (totalCents > 0) {
        return `${methodLabel}: ${formatMoney(totalCents)}`;
      }
      if (instCents > 0) {
        return `${methodLabel}: ${formatMoney(instCents)}`;
      }
      return methodLabel;
    })
    .filter(Boolean);

  if (formattedOptions.length > 0) {
    const joined = formattedOptions.join(" | ");
    if (!paymentTerms.toLowerCase().includes(formattedOptions[0].toLowerCase())) {
      parts.push(joined);
    }
  }

  return parts.join(" — ").trim();
}

function resolveScheduledInstallments(
  rawSchedule: unknown,
  fallbackTotalCents: number,
): CompiledContractInstallmentRow[] {
  if (!Array.isArray(rawSchedule) || rawSchedule.length === 0) return [];
  // Somente trata como cronograma quando os itens possuem vencimento explícito (evita confundir opções de pagamento com parcelas)
  const hasExplicitSchedule = rawSchedule.some(
    (item: any) => item && typeof item === "object" && Boolean(item.due_date || item.dueDate),
  );
  if (!hasExplicitSchedule) return [];

  return rawSchedule.map((inst: any, idx: number) => ({
    installmentNumber: inst.installment_number || inst.installmentNumber || idx + 1,
    dueDate: String(inst.due_date || inst.dueDate || "Conforme faturamento"),
    amountCents: Number(inst.amount_cents || inst.installment_value_cents || fallbackTotalCents || 0),
    method: String(inst.method || "A combinar").toUpperCase(),
    status: String(inst.status || "Prevista"),
  }));
}

function estimateContractPageCount(markdown: string): number {
  const lines = String(markdown || "").split(/\r?\n/).length;
  return Math.max(1, Math.min(24, Math.ceil(lines / 42)));
}

export const compileContractFromQuote = createServerFn({ method: "POST" })
  .validator(
    z.object({
      quoteId: z.string().uuid(),
      templateId: z.string().optional(),
      customTitle: z.string().optional(),
      sectionConfig: SectionConfigSchema,
      customVariables: z.record(z.string(), z.string()).optional(),
    }),
  )
  .handler(
    async ({
      data: input,
    }): Promise<{
      success: boolean;
      contractId: string;
      versionId: string;
      publicToken: string;
      templateTitle: string;
      compiled: CompiledContractOutput;
    }> => {
      const supabase = getServerClient();
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ["owner", "admin", "manager", "seller"]);
      const storeId = identity.store_id;

      // 1. Carrega orcamento + itens + proposta de turismo opcional + loja
      const [{ data: quote, error: qErr }, { data: quoteItems }, { data: travelProp }, { data: storeRow }] =
        await Promise.all([
          supabase
            .from("quotes")
            .select("*")
            .eq("id", input.quoteId)
            .eq("store_id", storeId)
            .maybeSingle(),
          supabase.from("quote_items").select("*").eq("quote_id", input.quoteId),
          supabase
            .from("travel_proposals")
            .select("*")
            .eq("id", input.quoteId)
            .eq("store_id", storeId)
            .maybeSingle(),
          supabase
            .from("stores")
            .select("id, name, cnpj, address, city, state, phone, email, primary_niche_id, settings")
            .eq("id", storeId)
            .maybeSingle(),
        ]);

      if (qErr || !quote) {
        throw new Error("Orçamento não encontrado nesta loja.");
      }

      const travelMeta = parseJsonSafe(quote.conditions);
      const linkedLeadId =
        (travelProp as any)?.lead_id ||
        (typeof travelMeta.lead_id === "string" ? travelMeta.lead_id : null);

      const [{ data: leadRow }, { data: customerRow }] = await Promise.all([
        linkedLeadId
          ? supabase
              .from("leads_crm")
              .select("*")
              .eq("id", linkedLeadId)
              .eq("store_id", storeId)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        quote.customer_id
          ? supabase
              .from("customers_crm")
              .select("*")
              .eq("id", quote.customer_id)
              .eq("store_id", storeId)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      const storeSettings = parseJsonSafe((storeRow as any)?.settings);
      const nicheHint =
        (storeRow as any)?.primary_niche_id ||
        storeSettings.niche_id ||
        storeSettings.niche ||
        travelMeta.niche_id ||
        travelMeta.niche ||
        (storeRow as any)?.niche_id;
      const blueprint = getNicheContractBlueprint(nicheHint);

      // 2. Normaliza itens do orcamento / proposta
      const items: CompiledContractItemRow[] = [];
      if (Array.isArray(quoteItems) && quoteItems.length > 0) {
        for (const it of quoteItems as any[]) {
          items.push({
            title: String(it.title || it.name || it.description || "Item do Orçamento"),
            sku: it.sku || undefined,
            unit: it.unit || it.metadata?.unit || "un",
            quantity: Number(it.quantity || 1),
            unitPriceCents: Number(it.unit_price_cents || 0),
            totalPriceCents: Number(
              it.total_cents ?? Number(it.unit_price_cents || 0) * Number(it.quantity || 1),
            ),
          });
        }
      } else if (
        (Array.isArray((travelProp as any)?.hotels) && (travelProp as any).hotels.length > 0) ||
        (Array.isArray((travelProp as any)?.transfers) && (travelProp as any).transfers.length > 0) ||
        (Array.isArray((travelProp as any)?.tours) && (travelProp as any).tours.length > 0)
      ) {
        const qHotels = Array.isArray((travelProp as any)?.hotels) ? (travelProp as any).hotels : [];
        const qTransfers = Array.isArray((travelProp as any)?.transfers) ? (travelProp as any).transfers : [];
        const qTours = Array.isArray((travelProp as any)?.tours) ? (travelProp as any).tours : [];
        items.push({
          title: String(travelMeta.title || (travelProp as any)?.title || `Pacote Turístico ${quote.destination || ""}`).trim(),
          unit: "pacote",
          quantity: 1,
          unitPriceCents: Number(quote.total_cents || 0),
          totalPriceCents: Number(quote.total_cents || 0),
        });
        for (const h of qHotels) {
          const hPrice = Number(h.price_cents || 0);
          items.push({
            title: `Hospedagem: ${h.hotel_name || h.name || "Hotel Selecionado"}`,
            unit: h.nights_count ? `${h.nights_count} noite(s)` : "incluso",
            quantity: 1,
            unitPriceCents: hPrice,
            totalPriceCents: hPrice,
          });
        }
        for (const tr of qTransfers) {
          const tPrice = Number(tr.price_cents || 0);
          items.push({
            title: `Traslado: ${tr.name || tr.title || tr.route_name || tr.route || tr.description || "Receptivo Terrestre"}`,
            unit: tr.vehicle || tr.vehicle_type || "trecho",
            quantity: 1,
            unitPriceCents: tPrice,
            totalPriceCents: tPrice,
          });
        }
        for (const tu of qTours) {
          const tuPrice = Number(tu.price_cents || 0);
          items.push({
            title: `Passeio: ${tu.title || tu.name || tu.description || "Experiência"}`,
            unit: tu.duration || "passeio",
            quantity: 1,
            unitPriceCents: tuPrice,
            totalPriceCents: tuPrice,
          });
        }
      } else {
        items.push({
          title: String(
            travelMeta.title ||
              (travelProp as any)?.title ||
              quote.internal_notes ||
              `Orçamento #${quote.quote_number || quote.id.slice(0, 8)}`,
          ),
          unit: "un",
          quantity: 1,
          unitPriceCents: Number(quote.total_cents || 0),
          totalPriceCents: Number(quote.total_cents || 0),
        });
      }

      // 3. Mescla campos personalizados e especificacoes tecnicas
      const mergedCustomFields = normalizeCustomFieldMap({
        ...((customerRow as any)?.custom_fields || {}),
        ...((leadRow as any)?.custom_fields || {}),
        ...(travelMeta.custom_fields || {}),
        ...(((travelProp as any)?.pricing?.custom_fields as Record<string, unknown>) || {}),
      });

      const specs: Array<{ label: string; value: string }> = [];
      const destination = String(
        (travelProp as any)?.destination_city ||
          travelMeta.destination_city ||
          (leadRow as any)?.destination ||
          "",
      ).trim();
      const travelStart =
        (travelProp as any)?.travel_start_date ||
        travelMeta.travel_start_date ||
        (leadRow as any)?.travel_start ||
        null;
      const travelEnd =
        (travelProp as any)?.travel_end_date ||
        travelMeta.travel_end_date ||
        (leadRow as any)?.travel_end ||
        null;

      if (destination) specs.push({ label: "Destino / Objeto Principal", value: destination });
      if (travelStart) specs.push({ label: "Inicio / Embarque", value: String(travelStart) });
      if (travelEnd) specs.push({ label: "Termino / Retorno", value: String(travelEnd) });
      if (Array.isArray(quoteItems)) {
        for (const it of quoteItems as any[]) {
          const itemLabel = String(it.title || it.name || "Detalhe");
          if (it.description && it.description !== itemLabel) {
            specs.push({ label: itemLabel, value: String(it.description) });
          }
        }
      }
      for (const [k, rawVal] of Object.entries(mergedCustomFields)) {
        const formatted = formatFieldPrimitiveValue(rawVal);
        if (formatted && specs.length < 15) {
          specs.push({ label: formatDynamicFieldLabel(k), value: formatted });
        }
      }

      // 4. Roteiro & Passageiros (quando existentes)
      const rawItinerary = Array.isArray((travelProp as any)?.itinerary)
        ? (travelProp as any).itinerary
        : Array.isArray(travelMeta.itinerary)
        ? travelMeta.itinerary
        : [];
      const itinerary: CompiledContractItineraryRow[] = rawItinerary.map((d: any, idx: number) => ({
        day: d.day || d.day_number || idx + 1,
        title: String(d.title || `Etapa ${idx + 1}`),
        description: String(d.description || ""),
        meals: Array.isArray(d.meals) ? d.meals.join(", ") : d.meals ? String(d.meals) : undefined,
      }));

      const rawPassengers =
        Array.isArray((leadRow as any)?.pax_list) && (leadRow as any).pax_list.length > 0
          ? (leadRow as any).pax_list
          : Array.isArray(travelMeta.passengers)
          ? travelMeta.passengers
          : [];
      const passengers: CompiledContractPassengerRow[] = rawPassengers
        .filter((p: any) => p?.name || p?.full_name)
        .map((p: any) => ({
          name: String(p.name || p.full_name),
          document: p.document || p.cpf || p.rg || undefined,
          birthDate: p.birth_date || p.birthDate || undefined,
          role: p.role || undefined,
          boardingPoint: p.boarding_point || (mergedCustomFields.boarding_point ? String(mergedCustomFields.boarding_point) : undefined),
        }));

      const rawSchedule =
        travelMeta.pricing?.payment_schedule ||
        (travelProp as any)?.pricing?.payment_schedule ||
        travelMeta.pricing?.installments_options ||
        (travelProp as any)?.pricing?.installments_options;
      const installments = resolveScheduledInstallments(rawSchedule, Number(quote.total_cents || 0));

      const clientName = String(
        quote.guest_name ||
          (travelProp as any)?.client_name ||
          travelMeta.client_name ||
          (customerRow as any)?.full_name ||
          (leadRow as any)?.full_name ||
          "Cliente",
      ).trim();
      const clientDocument = String(
        travelMeta.client_document ||
          (customerRow as any)?.document ||
          (leadRow as any)?.document ||
          mergedCustomFields.document ||
          "",
      ).trim();
      const clientEmail = String(
        quote.guest_email ||
          (travelProp as any)?.client_email ||
          travelMeta.client_email ||
          (customerRow as any)?.email ||
          (leadRow as any)?.email ||
          "",
      ).trim();
      const clientPhone = String(
        quote.guest_phone ||
          (travelProp as any)?.client_whatsapp ||
          travelMeta.client_whatsapp ||
          (customerRow as any)?.phone ||
          (leadRow as any)?.phone ||
          "",
      ).trim();

      const contractTitle =
        input.customTitle?.trim() ||
        `Contrato Comercial · ${travelMeta.title || (travelProp as any)?.title || quote.internal_notes || `#${quote.quote_number || quote.id.slice(0, 8)}`}`;

      const paymentConditions =
        summarizeProposalPaymentOptions(travelMeta.pricing || (travelProp as any)?.pricing) ||
        String(travelMeta.payment_conditions || "Conforme orçamento aprovado");

      const compiled = compileContractDocument({
        title: contractTitle,
        nicheHint,
        templateId: input.templateId || travelMeta.template_id || blueprint.defaultTemplateId,
        sectionConfig: input.sectionConfig,
        issuer: {
          name: (storeRow as any)?.name || "Empresa Contratada",
          document: (storeRow as any)?.cnpj || "",
          address: (storeRow as any)?.address || "",
          cityState: [(storeRow as any)?.city, (storeRow as any)?.state].filter(Boolean).join(" / "),
          phone: (storeRow as any)?.phone || storeSettings.whatsapp_phone || "",
          email: (storeRow as any)?.email || "",
        },
        customer: {
          name: clientName,
          document: clientDocument,
          phone: clientPhone,
          email: clientEmail,
          address: (customerRow as any)?.address || "",
          cityState: [(customerRow as any)?.city, (customerRow as any)?.state].filter(Boolean).join(" / "),
        },
        items,
        specs,
        itinerary,
        passengers,
        installments,
        customFields: mergedCustomFields,
        summaryText: quote.internal_notes || undefined,
        totalValueCents: Number(quote.total_cents || 0),
        discountCents: Number(quote.discount_cents || 0),
        paymentConditions,
        validUntil: quote.valid_until,
        travelStartDate: travelStart,
        travelEndDate: travelEnd,
        destination: destination || undefined,
        hotelName: (travelProp as any)?.hotels?.[0]?.hotel_name || undefined,
        boardingPoint: mergedCustomFields.boarding_point
          ? String(mergedCustomFields.boarding_point)
          : undefined,
        customVariables: input.customVariables,
      });

      const dbCategory = mapBlueprintToDbContractCategory(blueprint.contractCategory, blueprint.nicheId);
      const hashHex = await computeSha256Hex(compiled.contentMarkdown);
      const estimatedQuotePages = estimateContractPageCount(compiled.contentMarkdown);
      const autoFields = autoPositionSignatureFieldsFromContent(
        compiled.contentMarkdown,
        estimatedQuotePages,
        2,
      );
      const cleanQuoteDoc = clientDocument.replace(/\D/g, "");
      const quotePayers = [
        {
          id: "payer_primary",
          personType: cleanQuoteDoc.length === 14 ? "pj" : "pf",
          name: clientName,
          document: clientDocument || "",
          phone: clientPhone || "",
          email: clientEmail || "",
          address: (customerRow as any)?.address || "",
          isAlsoTraveler: true,
        },
      ];

      // 5. Persiste contracts + contract_versions + signature_envelopes com rollback seguro
      const { data: newContract, error: ctrErr } = await supabase
        .from("contracts")
        .insert({
          store_id: storeId,
          creator_id: identity.id,
          lead_id: linkedLeadId || null,
          customer_id: (customerRow as any)?.id || null,
          entity_type: "quote",
          entity_id: quote.id,
          title: contractTitle,
          category: dbCategory,
          status: "draft",
          current_version: 1,
          metadata: {
            store_id: storeId,
            quote_id: quote.id,
            proposal_id: (travelProp as any)?.id || null,
            lead_id: linkedLeadId || null,
            customer_id: (customerRow as any)?.id || null,
            client_name: clientName,
            client_document: clientDocument || null,
            client_email: clientEmail || null,
            client_phone: clientPhone || "",
            destination: destination || null,
            package_summary: compiled.summaryText,
            total_value_cents: Number(quote.total_cents || 0),
            payment_conditions: paymentConditions,
            passengers,
            payers: quotePayers,
            template_id: compiled.templateIdUsed,
            niche_id: compiled.nicheId,
          },
        })
        .select("id, verification_code")
        .single();

      if (ctrErr || !newContract?.id) {
        throw new Error(`Erro ao registrar contrato do orçamento: ${ctrErr?.message || "falha desconhecida"}`);
      }

      const { data: version, error: verErr } = await supabase
        .from("contract_versions")
        .insert({
          contract_id: newContract.id,
          version_number: 1,
          title: contractTitle,
          content_markdown: compiled.contentMarkdown,
          clauses: compiled.clauses,
          variables: compiled.variablesApplied,
          hash_sha256: hashHex,
          signature_fields: autoFields,
          page_count: estimatedQuotePages,
          is_sealed: false,
        })
        .select("id")
        .single();

      if (verErr || !version?.id) {
        await supabase.from("contracts").delete().eq("id", newContract.id);
        throw new Error(`Erro ao criar versão do contrato: ${verErr?.message || "falha desconhecida"}`);
      }

      await supabase.from("signature_envelopes").insert({
        contract_version_id: version.id,
        signer_name: clientName,
        signer_email: clientEmail || "cliente@waesy.com",
        signer_phone: clientPhone || null,
        signer_cpf: clientDocument || null,
        dispatch_channel: clientPhone ? "whatsapp" : "email",
        status: "pending",
      });

      await supabase
        .from("quotes")
        .update({ status: "converted", updated_at: new Date().toISOString() })
        .eq("id", quote.id)
        .eq("store_id", storeId);

      return {
        success: true,
        contractId: newContract.id,
        versionId: version.id,
        publicToken: newContract.verification_code || newContract.id,
        templateTitle: compiled.templateTitle,
        compiled,
      };
    },
  );

export const issueCustomizedContractFromProposal = createServerFn({ method: "POST" })
  .validator(
    z.object({
      proposalId: z.string().uuid(),
      clientDocument: z.string().optional(),
      templateId: z.string().optional(),
      customTitle: z.string().optional(),
      sectionConfig: SectionConfigSchema,
      customVariables: z.record(z.string(), z.string()).optional(),
      allowAdminOverride: z.boolean().optional(),
    }),
  )
  .handler(
    async ({
      data: input,
    }): Promise<{
      success: boolean;
      contractId: string;
      publicToken: string;
      templateTitle: string;
    }> => {
      const supabase = getServerClient();
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ["owner", "admin", "manager", "seller"]);
      const storeId = identity.store_id;

      const {
        ensureStaffProposalAcceptanceForAction,
        normalizeAndValidateCpfCnpj,
      } = await import("./travel-proposal-staff-acceptance.server");

      const normalizedClientDocument = normalizeAndValidateCpfCnpj(input.clientDocument);

      if (input.allowAdminOverride) {
        const { data: propForOverride, error: propOverrideErr } = await supabase
          .from("travel_proposals")
          .select("*")
          .eq("id", input.proposalId)
          .eq("store_id", storeId)
          .maybeSingle();
        if (propOverrideErr) {
          throw new Error(`Não foi possível carregar a proposta: ${propOverrideErr.message}`);
        }
        if (!propForOverride) {
          throw new Error("Proposta não encontrada nesta loja.");
        }
        await ensureStaffProposalAcceptanceForAction({
          supabase,
          storeId,
          proposalId: input.proposalId,
          actorProfileId: identity.id,
          proposalRow: propForOverride as Record<string, any>,
          clientDocument: normalizedClientDocument,
          reason: "staff_direct_tabular_contract_emission",
        });
      }

      // Garante TODAS as travas P0 de snapshot, aceite e autorizacao no RPC oficial antes de personalizar a minuta
      const { data: rpcRes, error: rpcErr } = await (supabase.rpc as any)(
        "create_staff_travel_contract_from_proposal",
        {
          p_proposal_id: input.proposalId,
          p_store_id: storeId,
          p_actor_profile_id: identity.id,
          p_client_document: normalizedClientDocument,
        },
      );

      if (rpcErr || !rpcRes?.contract_id) {
        throw new Error(rpcErr?.message || "Não foi possível gerar o contrato da proposta.");
      }

      const contractId = String(rpcRes.contract_id);
      const publicToken = String(rpcRes.public_token || contractId);

      const [{ data: contractRow }, { data: propRow }, { data: storeRow }] = await Promise.all([
        supabase.from("contracts").select("*").eq("id", contractId).maybeSingle(),
        supabase
          .from("travel_proposals")
          .select("*")
          .eq("id", input.proposalId)
          .eq("store_id", storeId)
          .maybeSingle(),
        supabase
          .from("stores")
          .select("id, name, cnpj, address, city, state, phone, email, primary_niche_id, settings")
          .eq("id", storeId)
          .maybeSingle(),
      ]);

      const { data: currentVersion } = await supabase
        .from("contract_versions")
        .select("*")
        .eq("contract_id", contractId)
        .eq("version_number", contractRow?.current_version || 1)
        .maybeSingle();

      if (contractRow && contractRow.store_id && contractRow.store_id !== storeId) {
        throw new Error("Contrato pertence a outra agência; acesso negado.");
      }

      // Nunca altera versao ja selada/assinada
      if (!contractRow || !currentVersion || currentVersion.is_sealed) {
        return {
          success: true,
          contractId,
          publicToken,
          templateTitle: String(contractRow?.title || "Contrato Turístico"),
        };
      }

      const meta = parseJsonSafe(contractRow.metadata);
      const leadId = (propRow as any)?.lead_id || meta.lead_id || null;
      const { data: leadRow } = leadId
        ? await supabase
            .from("leads_crm")
            .select("*")
            .eq("id", leadId)
            .eq("store_id", storeId)
            .maybeSingle()
        : { data: null };

      const mergedCustomFields = normalizeCustomFieldMap({
        ...((leadRow as any)?.custom_fields || {}),
        ...(((propRow as any)?.pricing?.custom_fields as Record<string, unknown>) || {}),
        ...(((propRow as any)?.custom_fields as Record<string, unknown>) || {}),
      });

      const propOptions = Array.isArray((propRow as any)?.options) ? (propRow as any).options : [];
      const selectedOpt = meta.selected_option_id
        ? propOptions.find((o: any) => o?.id === meta.selected_option_id)
        : null;
      const effectivePricing =
        selectedOpt?.pricing && typeof selectedOpt.pricing === "object"
          ? { ...((propRow as any)?.pricing || {}), ...selectedOpt.pricing }
          : (propRow as any)?.pricing || {};
      const flights =
        Array.isArray(selectedOpt?.flights) && selectedOpt.flights.length > 0
          ? selectedOpt.flights
          : Array.isArray((propRow as any)?.flights)
            ? (propRow as any).flights
            : [];
      const hotels =
        Array.isArray(selectedOpt?.hotels) && selectedOpt.hotels.length > 0
          ? selectedOpt.hotels
          : Array.isArray((propRow as any)?.hotels)
            ? (propRow as any).hotels
            : [];
      const transfers =
        Array.isArray(selectedOpt?.transfers) && selectedOpt.transfers.length > 0
          ? selectedOpt.transfers
          : Array.isArray((propRow as any)?.transfers)
            ? (propRow as any).transfers
            : [];
      const tours =
        Array.isArray(selectedOpt?.tours) && selectedOpt.tours.length > 0
          ? selectedOpt.tours
          : Array.isArray((propRow as any)?.tours)
            ? (propRow as any).tours
            : [];
      const itineraryRaw =
        Array.isArray(selectedOpt?.itinerary) && selectedOpt.itinerary.length > 0
          ? selectedOpt.itinerary
          : Array.isArray((propRow as any)?.itinerary)
            ? (propRow as any).itinerary
            : [];
      const includesRaw =
        Array.isArray(selectedOpt?.includes) && selectedOpt.includes.length > 0
          ? selectedOpt.includes
          : Array.isArray((propRow as any)?.includes)
            ? (propRow as any).includes
            : [];
      const excludesRaw =
        Array.isArray(selectedOpt?.excludes) && selectedOpt.excludes.length > 0
          ? selectedOpt.excludes
          : Array.isArray((propRow as any)?.excludes)
            ? (propRow as any).excludes
            : [];

      const totalValueCents = Number(
        meta.total_value_cents ||
          effectivePricing?.total_price_cents ||
          effectivePricing?.total_cents ||
          0,
      );
      const items: CompiledContractItemRow[] = [];

      items.push({
        title: String(propRow?.title || meta.destination || "Pacote Turístico Contratado"),
        unit: "pacote",
        quantity: 1,
        unitPriceCents: totalValueCents,
        totalPriceCents: totalValueCents,
      });

      for (const h of hotels) {
        items.push({
          title: `Hospedagem: ${h.hotel_name || h.name || "Hotel Selecionado"}${h.board_basis || h.meal_plan ? ` (${h.board_basis || h.meal_plan})` : ""}`,
          unit: h.nights_count ? `${h.nights_count} noite(s)` : "incluso",
          quantity: 1,
          unitPriceCents: 0,
          totalPriceCents: 0,
        });
      }
      for (const f of flights) {
        items.push({
          title: `Aéreo: ${f.airline_name || f.airline || "Voo"} (${f.origin_iata || f.origin_city || "Origem"} -> ${f.destination_iata || f.destination_city || "Destino"})`,
          unit: "trecho",
          quantity: 1,
          unitPriceCents: 0,
          totalPriceCents: 0,
        });
      }
      for (const tr of transfers) {
        items.push({
          title: `Traslado: ${tr.name || tr.title || tr.route_name || tr.route || tr.description || "Receptivo Terrestre"}${tr.vehicle || tr.vehicle_type ? ` (${tr.vehicle || tr.vehicle_type})` : ""}`,
          unit: tr.is_private ? "privativo" : "incluso",
          quantity: 1,
          unitPriceCents: 0,
          totalPriceCents: 0,
        });
      }
      for (const tu of tours) {
        items.push({
          title: `Passeio: ${tu.title || tu.name || tu.description || "Experiência Local"}${tu.date ? ` (${tu.date})` : ""}`,
          unit: tu.duration || (tu.included === false ? "opcional" : "incluso"),
          quantity: 1,
          unitPriceCents: 0,
          totalPriceCents: 0,
        });
      }

      const specs: Array<{ label: string; value: string }> = [];
      if (meta.destination) specs.push({ label: "Destino", value: String(meta.destination) });
      if (meta.travel_start_date) {
        specs.push({ label: "Embarque", value: formatDatePtBrSafe(String(meta.travel_start_date)) });
      }
      if (meta.travel_end_date) {
        specs.push({ label: "Retorno", value: formatDatePtBrSafe(String(meta.travel_end_date)) });
      }
      const adultsCount = Number((propRow as any)?.adults_count || 0);
      const childrenCount = Number((propRow as any)?.children_count || 0);
      if (adultsCount > 0 || childrenCount > 0) {
        specs.push({
          label: "Composição de Viajantes",
          value: [
            adultsCount > 0 ? `${adultsCount} adulto(s)` : "",
            childrenCount > 0 ? `${childrenCount} criança(s)` : "",
          ]
            .filter(Boolean)
            .join(" + "),
        });
      }
      if (Array.isArray((propRow as any)?.children_ages) && (propRow as any).children_ages.length > 0) {
        specs.push({
          label: "Idades das Crianças",
          value: (propRow as any).children_ages.map((a: number) => `${a} anos`).join(", "),
        });
      }
      if (includesRaw.length > 0) {
        specs.push({ label: "Serviços Inclusos", value: includesRaw.join(", ") });
      }
      if (excludesRaw.length > 0) {
        specs.push({ label: "Não Incluso", value: excludesRaw.join(", ") });
      }
      if (typeof (propRow as any)?.special_notes === "string" && (propRow as any).special_notes.trim()) {
        specs.push({ label: "Observações da Proposta", value: (propRow as any).special_notes.trim() });
      }

      const passengersRaw =
        Array.isArray(meta.passengers) && meta.passengers.length > 0
          ? meta.passengers
          : Array.isArray((leadRow as any)?.pax_list) && (leadRow as any).pax_list.length > 0
            ? (leadRow as any).pax_list
            : [{ name: String(meta.client_name || (propRow as any)?.client_name || "Passageiro Titular") }];

      const normalizedPassengers = passengersRaw.map((p: any, idx: number) => ({
        name: String(p?.name || p?.full_name || "Passageiro"),
        document:
          (idx === 0 && normalizedClientDocument ? normalizedClientDocument : null) ||
          p?.document ||
          p?.cpf ||
          p?.rg ||
          undefined,
        birthDate: p?.birthDate || p?.birth_date || undefined,
        role: p?.role || (idx === 0 ? "Titular" : "Passageiro"),
        boardingPoint:
          p?.boardingPoint ||
          p?.boarding_point ||
          (mergedCustomFields.boarding_point ? String(mergedCustomFields.boarding_point) : undefined),
      }));

      const resolvedClientDocument =
        normalizedClientDocument ||
        (typeof meta.client_document === "string" && meta.client_document.trim()
          ? meta.client_document.trim()
          : "");
      const rawMetaConditions = String(meta.payment_conditions || "").trim();
      const proposalPaymentSummary = summarizeProposalPaymentOptions(effectivePricing);
      const effectivePaymentConditions =
        proposalPaymentSummary && isGenericPendingPaymentText(rawMetaConditions)
          ? proposalPaymentSummary
          : rawMetaConditions || proposalPaymentSummary || "Conforme condições da proposta aprovada";

      const storeSettings = parseJsonSafe((storeRow as any)?.settings);
      const customClauses = Array.isArray(storeSettings.tourism_contract_clauses)
        ? storeSettings.tourism_contract_clauses
        : undefined;

      const resolvedTitle =
        input.customTitle?.trim() || String(contractRow.title || "Contrato Turístico");
      const compiled = compileContractDocument({
        title: resolvedTitle,
        nicheHint: "tourism",
        templateId: input.templateId || "template-turismo-pacote-viagem",
        sectionConfig: input.sectionConfig,
        issuer: {
          name: (storeRow as any)?.name || "Agência Contratada",
          document: (storeRow as any)?.cnpj || "",
          address: (storeRow as any)?.address || "",
          cityState: [(storeRow as any)?.city, (storeRow as any)?.state].filter(Boolean).join(" / "),
          phone: (storeRow as any)?.phone || storeSettings.whatsapp_phone || "",
          email: (storeRow as any)?.email || "",
        },
        customer: {
          name: String(meta.client_name || (propRow as any)?.client_name || "Cliente"),
          document: resolvedClientDocument,
          phone: String(meta.client_phone || (propRow as any)?.client_whatsapp || ""),
          email: String(meta.client_email || (propRow as any)?.client_email || ""),
        },
        items,
        specs,
        itinerary: itineraryRaw.map((d: any, idx: number) => ({
          day: d.day || d.day_number || idx + 1,
          title: String(d.title || `Etapa ${idx + 1}`),
          description: String(d.description || ""),
          meals: Array.isArray(d.meals) ? d.meals.join(", ") : d.meals ? String(d.meals) : undefined,
        })),
        passengers: normalizedPassengers,
        installments: resolveScheduledInstallments(
          effectivePricing?.payment_schedule,
          totalValueCents,
        ),
        customFields: mergedCustomFields,
        summaryText: meta.package_summary || undefined,
        totalValueCents,
        paymentConditions: effectivePaymentConditions,
        travelStartDate: meta.travel_start_date || (propRow as any)?.travel_start_date || null,
        travelEndDate: meta.travel_end_date || (propRow as any)?.travel_end_date || null,
        destination: meta.destination || (propRow as any)?.destination_city || null,
        hotelName: hotels[0]?.hotel_name || hotels[0]?.name || null,
        boardingPoint: mergedCustomFields.boarding_point
          ? String(mergedCustomFields.boarding_point)
          : undefined,
        customVariables: input.customVariables,
        extraClauses: !input.templateId && customClauses ? customClauses : undefined,
      });

      // Anexa cláusula regulatória (taxas locais, escalas, documentação) quando aplicável
      let finalContentMarkdown = compiled.contentMarkdown;
      let finalClauses = [...compiled.clauses];
      if (input.sectionConfig?.includeLegalClauses !== false && propRow) {
        try {
          const unified = buildUnifiedTripIntelligence({
            destination: [(propRow as any).destination_city, (propRow as any).title]
              .filter(Boolean)
              .join(" "),
            flights,
            paxCount: Math.max(1, (adultsCount || 1) + (childrenCount || 0)),
            departureDate: (propRow as any).travel_start_date || null,
            returnDate: (propRow as any).travel_end_date || null,
            overrides: (propRow as any).custom_fields?.regulatory_overrides || null,
            customNote: (propRow as any).custom_fields?.regulatory_custom_note || null,
          });
          if (
            unified.contractClauseText &&
            !finalClauses.some((c) => c.section === "TAXAS LOCAIS, ESCALAS E DOCUMENTAÇÃO")
          ) {
            finalClauses.push({
              number: finalClauses.length + 1,
              section: "TAXAS LOCAIS, ESCALAS E DOCUMENTAÇÃO",
              clause_text: unified.contractClauseText,
              is_mandatory: true,
            });
            finalContentMarkdown = `${finalContentMarkdown}\n\n### TAXAS LOCAIS, ESCALAS E DOCUMENTAÇÃO\n\n${unified.contractClauseText}`;
          }
        } catch {
          // Anexo regulatório não-bloqueante
        }
      }

      const estimatedPageCount = estimateContractPageCount(finalContentMarkdown);
      const autoFields = autoPositionSignatureFieldsFromContent(
        finalContentMarkdown,
        estimatedPageCount,
        2,
      );
      const hashHex = await computeSha256Hex(finalContentMarkdown);

      const existingPayers = Array.isArray(meta.payers) && meta.payers.length > 0 ? meta.payers : null;
      const hydratedPayers =
        existingPayers ||
        [
          {
            id: "payer_primary",
            personType: resolvedClientDocument.length === 14 ? "pj" : "pf",
            name: String(meta.client_name || (propRow as any)?.client_name || "Cliente"),
            document: resolvedClientDocument,
            phone: String(meta.client_phone || (propRow as any)?.client_whatsapp || ""),
            email: String(meta.client_email || (propRow as any)?.client_email || ""),
            isAlsoTraveler: true,
          },
        ];

      const [versionUpdateRes, contractUpdateRes] = await Promise.all([
        supabase
          .from("contract_versions")
          .update({
            title: input.customTitle?.trim() || currentVersion.title,
            content_markdown: finalContentMarkdown,
            clauses: finalClauses,
            variables: compiled.variablesApplied,
            hash_sha256: hashHex,
            signature_fields: autoFields,
            page_count: estimatedPageCount,
          })
          .eq("id", currentVersion.id)
          .eq("contract_id", contractId)
          .eq("is_sealed", false),
        supabase
          .from("contracts")
          .update({
            store_id: storeId,
            title: resolvedTitle,
            metadata: {
              ...meta,
              client_document: resolvedClientDocument || null,
              payment_conditions: effectivePaymentConditions,
              passengers: normalizedPassengers,
              payers: hydratedPayers,
              package_summary: compiled.summaryText,
              template_id: compiled.templateIdUsed,
            },
          })
          .eq("id", contractId),
      ]);

      if (versionUpdateRes?.error) {
        throw new Error(
          `Contrato emitido, mas falhou ao salvar a minuta tabular: ${versionUpdateRes.error.message}`,
        );
      }
      if (contractUpdateRes?.error) {
        throw new Error(
          `Contrato emitido, mas falhou ao atualizar os metadados do contrato: ${contractUpdateRes.error.message}`,
        );
      }

      const { propagateProposalContractIssuance } = await import(
        "./contract-proposal-propagation.server"
      );
      await propagateProposalContractIssuance({
        supabase,
        storeId,
        actorProfileId: identity.id,
        contractId,
        publicToken,
        contractTitle: resolvedTitle,
        proposalId: input.proposalId,
        proposalRow: (propRow as Record<string, any>) || null,
        totalValueCents,
      });

      return {
        success: true,
        contractId,
        publicToken,
        templateTitle: compiled.templateTitle,
      };
    },
  );
