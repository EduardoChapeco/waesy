/**
 * travel-continuous-flow.functions.ts — Server Functions da Onda 1 do Turismo
 * Implementa:
 * 1. Qualificação Canônica de Leads Multi-Nicho
 * 2. Assinantes & Pagadores Múltiplos (Multi-Payer Contracts)
 * 3. Livro-Razão de Blindagem Fiscal & Split da Agência
 * 4. Fechamento de Competência Imutável
 * 5. Catálogo Soberano de Companhias Aéreas & Check-in
 */

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { getServerClient, getAnonServerClient } from "@/lib/supabase";
import { getServerIdentity, requireStaff, assertStoreAccess, STAFF_ROLES } from "@/lib/server-access";
import {
  normalizeDestinationTagList,
  normalizeRoomsFromLeadOrLegacy,
} from "@/lib/travel/opportunity-matching-engine";
import type {
  TravelLeadQualificationDTO,
  TravelContractSignerDTO,
  TravelTaxShieldLedgerDTO,
  TravelMonthlyClosingDTO,
  TravelAirlineLinkDTO,
} from "@/types/travel-continuous-flow";

// ── 1. Qualificação de Leads Multi-Nicho ─────────────────────────────────────

const UpsertLeadQualificationSchema = z.object({
  leadId: z.string().uuid(),
  nicheCategory: z.enum([
    "pacote_completo",
    "somente_aereo",
    "cruzeiro",
    "eurotrip",
    "locacao_carro",
    "seguro_viagem",
    "hospedagem",
    "outro",
  ]).default("pacote_completo"),
  originCity: z.string().optional().nullable(),
  destinationCities: z.array(z.string()).default([]),
  preferredDepartureDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  preferredReturnDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  flexibilityDays: z.number().int().min(0).max(30).default(0),
  paxAdults: z.number().int().min(1).max(50).default(2),
  paxChildren: z.number().int().min(0).max(50).default(0),
  paxChildrenAges: z.array(z.number().int().min(0).max(17)).default([]),
  paxInfants: z.number().int().min(0).max(20).default(0),
  paxInfantsBirthdates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).default([]),
  cabinPreference: z.enum(["economic", "premium_economy", "business", "first"]).default("economic"),
  hotelStarsMin: z.number().int().min(1).max(5).default(3),
  hotelMealPlan: z.enum(["room_only", "breakfast", "half_board", "full_board", "all_inclusive"]).default("breakfast"),
  budgetMaxCents: z.number().int().nonnegative().optional().nullable(),
  specialNotes: z.string().max(2000).optional().nullable(),
  assignedAgentId: z.string().uuid().optional().nullable(),
  qualificationScore: z.number().int().min(0).max(100).default(50),
});

export const upsertLeadQualification = createServerFn({ method: "POST" })
  .validator(UpsertLeadQualificationSchema)
  .handler(async ({ data }): Promise<{ success: boolean; id: string; syncWarning?: string }> => {
    const identity = await requireStaff();
    const supabase = getServerClient();

    const { data: lead, error: leadErr } = await supabase
      .from("leads_crm")
      .select("id, store_id")
      .eq("id", data.leadId)
      .eq("store_id", identity.store_id)
      .single();

    if (leadErr || !lead) {
      throw new Error("Lead não encontrado nesta agência.");
    }

    const { data: existing } = await supabase
      .from("travel_leads_qualification")
      .select("id")
      .eq("lead_id", data.leadId)
      .maybeSingle();

    let savedId = existing?.id;

    if (existing?.id) {
      const { error: updErr } = await supabase
        .from("travel_leads_qualification")
        .update({
          niche_category: data.nicheCategory,
          origin_city: data.originCity || null,
          destination_cities: data.destinationCities,
          preferred_departure_date: data.preferredDepartureDate || null,
          preferred_return_date: data.preferredReturnDate || null,
          flexibility_days: data.flexibilityDays,
          pax_adults: data.paxAdults,
          pax_children: data.paxChildren,
          pax_children_ages: data.paxChildrenAges,
          pax_infants: data.paxInfants,
          pax_infants_birthdates: data.paxInfantsBirthdates,
          cabin_preference: data.cabinPreference,
          hotel_stars_min: data.hotelStarsMin,
          hotel_meal_plan: data.hotelMealPlan,
          budget_max_cents: data.budgetMaxCents || null,
          special_notes: data.specialNotes || null,
          assigned_agent_id: data.assignedAgentId || null,
          qualification_score: data.qualificationScore,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id);

      if (updErr) throw new Error("Erro ao atualizar qualificação do lead: " + updErr.message);
    } else {
      const { data: created, error: insErr } = await supabase
        .from("travel_leads_qualification")
        .insert({
          lead_id: data.leadId,
          store_id: identity.store_id,
          niche_category: data.nicheCategory,
          origin_city: data.originCity || null,
          destination_cities: data.destinationCities,
          preferred_departure_date: data.preferredDepartureDate || null,
          preferred_return_date: data.preferredReturnDate || null,
          flexibility_days: data.flexibilityDays,
          pax_adults: data.paxAdults,
          pax_children: data.paxChildren,
          pax_children_ages: data.paxChildrenAges,
          pax_infants: data.paxInfants,
          pax_infants_birthdates: data.paxInfantsBirthdates,
          cabin_preference: data.cabinPreference,
          hotel_stars_min: data.hotelStarsMin,
          hotel_meal_plan: data.hotelMealPlan,
          budget_max_cents: data.budgetMaxCents || null,
          special_notes: data.specialNotes || null,
          assigned_agent_id: data.assignedAgentId || null,
          qualification_score: data.qualificationScore,
        })
        .select("id")
        .single();

      if (insErr || !created?.id) {
        throw new Error("Erro ao criar qualificação do lead: " + (insErr?.message || "ID ausente"));
      }
      savedId = created.id;
    }

    // Sincroniza qualificação estruturada com leads_crm para unificação total no Radar de Oportunidades
    try {
      const destTags = normalizeDestinationTagList(data.destinationCities);
      const roomNorm = normalizeRoomsFromLeadOrLegacy({
        adultsCount: data.paxAdults,
        childrenCount: data.paxChildren,
        childrenAges: data.paxChildrenAges,
      });
      const leadSyncPatch: Record<string, any> = {
        ...(destTags.length > 0
          ? {
              destination: destTags.map((d) => d.label).join(", "),
              destination_tags: destTags,
            }
          : {}),
        ...(data.originCity ? { departure_city: data.originCity } : {}),
        ...(data.preferredDepartureDate ? { travel_start: data.preferredDepartureDate } : {}),
        ...(data.preferredReturnDate ? { travel_end: data.preferredReturnDate } : {}),
        flexibility_days: data.flexibilityDays,
        pax_adults: roomNorm.adultsCount,
        pax_children: roomNorm.childrenCount,
        pax_infants: data.paxInfants,
        pax_ages: roomNorm.childrenAges,
        children_ages: roomNorm.childrenAges,
        room_occupancies: roomNorm.rooms,
        ...(data.budgetMaxCents ? { budget_cents: data.budgetMaxCents, estimated_value_cents: data.budgetMaxCents } : {}),
        updated_at: new Date().toISOString(),
      };
      let { error: syncErr } = await supabase
        .from("leads_crm")
        .update(leadSyncPatch)
        .eq("id", data.leadId)
        .eq("store_id", identity.store_id);
      if (syncErr && /42703|column .* does not exist|PGRST204/i.test(`${syncErr.code || ""} ${syncErr.message || ""}`)) {
        for (const col of ["destination_tags", "flexibility_days", "children_ages", "room_occupancies", "budget_cents", "departure_city"]) {
          delete leadSyncPatch[col];
        }
        await supabase.from("leads_crm").update(leadSyncPatch).eq("id", data.leadId).eq("store_id", identity.store_id);
      }
      const { internalEvaluateDemandAgainstAllSupply } = await import("./opportunity-radar.functions");
      await internalEvaluateDemandAgainstAllSupply({ storeId: identity.store_id, leadId: data.leadId });
    } catch (syncError: any) {
      console.error("[upsertLeadQualification] Falha na sincronização do lead/radar:", syncError);
      return {
        success: true,
        id: String(savedId),
        syncWarning: `Qualificação salva, porém a sincronização com o CRM/radar falhou: ${syncError?.message || "erro desconhecido"}`,
      };
    }

    return { success: true, id: String(savedId) };
  });

export const getLeadQualification = createServerFn({ method: "GET" })
  .validator(z.object({ leadId: z.string().uuid() }))
  .handler(async ({ data }): Promise<TravelLeadQualificationDTO | null> => {
    const identity = await requireStaff();
    const supabase = getServerClient();

    const { data: qual, error } = await supabase
      .from("travel_leads_qualification")
      .select("*")
      .eq("lead_id", data.leadId)
      .eq("store_id", identity.store_id)
      .maybeSingle();

    if (error) throw new Error("Erro ao consultar qualificação do lead: " + error.message);
    return (qual as TravelLeadQualificationDTO) || null;
  });

// ── 2. Assinantes Múltiplos (Multi-Payer Contracts) ──────────────────────────

const SignerInputSchema = z.object({
  signerRole: z.enum(["primary_contractor", "payer", "legal_guardian", "witness"]).default("payer"),
  fullName: z.string().trim().min(2).max(160),
  cpfCnpj: z.string().trim().min(11).max(32),
  email: z.string().trim().email().optional().nullable(),
  whatsapp: z.string().trim().optional().nullable(),
  sharePercentage: z.number().min(0.01).max(100.0).default(100.0),
  shareAmountCents: z.number().int().nonnegative().optional(),
  paymentMethod: z.enum(["pix", "card", "boleto", "cash", "transfer", "other"]).default("pix"),
});

export const configureContractSigners = createServerFn({ method: "POST" })
  .validator(
    z.object({
      contractId: z.string().uuid(),
      signers: z.array(SignerInputSchema).min(1),
    }),
  )
  .handler(async ({ data }): Promise<{ success: boolean; signersCount: number }> => {
    const identity = await requireStaff();
    const supabase = getServerClient();

    // Validar se o contrato pertence à agência
    const { data: contract, error: cErr } = await supabase
      .from("travel_contracts")
      .select("id, store_id, total_value_cents")
      .eq("id", data.contractId)
      .eq("store_id", identity.store_id)
      .single();

    if (cErr || !contract) {
      throw new Error("Contrato não encontrado nesta agência.");
    }

    // Reconciliar a composição inteira antes de qualquer exclusão.
    const rowsToInsert = data.signers.map((s) => ({
      contract_id: data.contractId,
      store_id: identity.store_id,
      signer_role: s.signerRole,
      full_name: s.fullName,
      cpf_cnpj: s.cpfCnpj.replace(/\D/g, ""),
      email: s.email || null,
      whatsapp: s.whatsapp || null,
      share_percentage: s.sharePercentage,
      share_amount_cents: s.shareAmountCents ?? Math.round((contract.total_value_cents * s.sharePercentage) / 100),
      payment_method: s.paymentMethod,
      signature_status: "pending",
    }));

    const percentageTotal = rowsToInsert.reduce((total, row) => total + row.share_percentage, 0);
    const amountTotal = rowsToInsert.reduce((total, row) => total + row.share_amount_cents, 0);
    const contractTotal = Number(contract.total_value_cents);
    if (Math.abs(percentageTotal - 100) > 0.00000001) {
      throw new Error("As cotas dos pagadores devem somar 100%.");
    }
    if (!Number.isSafeInteger(contractTotal) || !Number.isSafeInteger(amountTotal) || amountTotal !== contractTotal) {
      throw new Error("As cotas em centavos devem corresponder ao total do contrato.");
    }

    // Sem RPC transacional: erros devem interromper o fluxo, nunca anunciar sucesso.
    const { error: deleteErr } = await supabase
      .from("travel_contract_signers")
      .delete()
      .eq("contract_id", data.contractId)
      .eq("signature_status", "pending");
    if (deleteErr) {
      throw new Error("Erro ao substituir assinantes do contrato: " + deleteErr.message);
    }

    const { error: insErr } = await supabase
      .from("travel_contract_signers")
      .insert(rowsToInsert);

    if (insErr) {
      throw new Error("Erro ao configurar assinantes do contrato: " + insErr.message);
    }

    return { success: true, signersCount: rowsToInsert.length };
  });

export const listContractSigners = createServerFn({ method: "GET" })
  .validator(z.object({ contractId: z.string().uuid() }))
  .handler(async ({ data }): Promise<TravelContractSignerDTO[]> => {
    const identity = await requireStaff();
    const supabase = getServerClient();

    const { data: rows, error } = await supabase
      .from("travel_contract_signers")
      .select("*")
      .eq("contract_id", data.contractId)
      .eq("store_id", identity.store_id)
      .order("created_at", { ascending: true });

    if (error) throw new Error("Erro ao listar assinantes do contrato: " + error.message);
    return (rows as TravelContractSignerDTO[]) || [];
  });

export const getPublicContractSignerByToken = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string().min(8).max(64) }))
  .handler(
    async ({
      data,
    }): Promise<{
      signer: TravelContractSignerDTO;
      contract: {
        id: string;
        contract_title: string;
        client_name: string;
        destination: string;
        package_summary: string;
        total_value_cents: number;
        payment_conditions: string;
      };
      agency: { name: string; whatsapp?: string | null };
    } | null> => {
      const supabase = getServerClient();

      const { data: signer, error: sErr } = await supabase
        .from("travel_contract_signers")
        .select("id, contract_id, store_id, signer_role, full_name, cpf_cnpj, email, whatsapp, share_percentage, share_amount_cents, payment_method, public_sign_token, signature_status, signed_at, rejection_reason, created_at, updated_at, travel_contracts(id, contract_title, client_name, destination, package_summary, total_value_cents, payment_conditions, store_id)")
        .eq("public_sign_token", data.token)
        .maybeSingle();

      if (sErr || !signer) return null;

      const rawContract = (signer as any).travel_contracts;
      let agencyName = "Agência Waesy";
      let agencyWhatsapp: string | null = null;

      if (rawContract?.store_id) {
        const { data: store } = await supabase
          .from("stores")
          .select("name, settings")
          .eq("id", rawContract.store_id)
          .maybeSingle();
        if (store) {
          agencyName = store.name;
          agencyWhatsapp = (store.settings as any)?.whatsapp || null;
        }
      }

      return {
        signer: {
          id: signer.id,
          contract_id: signer.contract_id,
          store_id: signer.store_id,
          signer_role: signer.signer_role,
          full_name: signer.full_name,
          cpf_cnpj: signer.cpf_cnpj,
          email: signer.email,
          whatsapp: signer.whatsapp,
          share_percentage: signer.share_percentage,
          share_amount_cents: signer.share_amount_cents,
          payment_method: signer.payment_method,
          public_sign_token: signer.public_sign_token,
          signature_status: signer.signature_status,
          signed_at: signer.signed_at,
          rejection_reason: signer.rejection_reason,
          created_at: signer.created_at,
          updated_at: signer.updated_at,
        },
        contract: {
          id: rawContract.id,
          contract_title: rawContract.contract_title,
          client_name: rawContract.client_name,
          destination: rawContract.destination,
          package_summary: rawContract.package_summary,
          total_value_cents: rawContract.total_value_cents,
          payment_conditions: rawContract.payment_conditions,
        },
        agency: { name: agencyName, whatsapp: agencyWhatsapp },
      };
    },
  );

export const signContractAsPayer = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string().min(8).max(64),
      acceptedTerms: z.boolean().refine((val) => val === true, "Aceite obrigatório"),
      signatureImage: z.string().max(350000).optional(),
    }),
  )
  .handler(
    async ({
      data,
    }): Promise<{
      success: boolean;
      signatureHash: string;
      allSignersCompleted?: boolean;
      generatedBoletosCount?: number;
      commissionRecorded?: boolean;
    }> => {
      const request = getRequest();
      const { getRealClientIP } = await import("@/lib/network-telemetry.server");
      const ipAddress = getRealClientIP(request);
      const userAgent = request.headers.get("user-agent")?.slice(0, 512) || "Desconhecido";
      const supabase = getServerClient();

      const { data: signer, error: sErr } = await supabase
        .from("travel_contract_signers")
        .select("id, contract_id, store_id, full_name, cpf_cnpj, share_amount_cents, payment_method, signature_status")
        .eq("public_sign_token", data.token)
        .maybeSingle();

      if (sErr || !signer) throw new Error("Assinante não encontrado.");
      if (signer.signature_status === "signed") {
        throw new Error("Este contrato já foi assinado por este pagador.");
      }

      const now = new Date().toISOString();
      const hashPayload = `${signer.contract_id}|${signer.id}|${signer.cpf_cnpj}|${now}|${ipAddress}`;
      const encoder = new TextEncoder();
      const hashBuffer = await crypto.subtle.digest("SHA-256", encoder.encode(hashPayload));
      const signatureHash = Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");

      const { data: updatedSigner, error: updErr } = await supabase
        .from("travel_contract_signers")
        .update({
          signature_status: "signed",
          signed_at: now,
          signer_ip: ipAddress,
          signer_user_agent: userAgent,
          signature_hash: signatureHash,
          audit_metadata: {
            signed_via: "web_mobile_flow",
            has_signature_image: Boolean(data.signatureImage),
            ...(data.signatureImage ? { signature_image_data_uri: data.signatureImage } : {}),
          },
          updated_at: now,
        })
        .eq("id", signer.id)
        .eq("signature_status", "pending")
        .select("id")
        .maybeSingle();

      if (updErr) throw new Error("Erro ao salvar assinatura eletrônica: " + updErr.message);
      if (!updatedSigner) throw new Error("A assinatura não pôde ser confirmada.");

      // Automação Pós-Assinatura: verificar se TODOS os pagadores/assinantes do contrato assinaram
      let allSignersCompleted = false;
      let generatedBoletosCount = 0;
      let commissionRecorded = false;

      if (signer.contract_id) {
        const { data: allSigners, error: signersErr } = await supabase
          .from("travel_contract_signers")
          .select("id, full_name, cpf_cnpj, share_amount_cents, payment_method, signature_status")
          .eq("contract_id", signer.contract_id);
        if (signersErr) {
          throw new Error("Erro ao validar assinantes vinculados ao contrato: " + signersErr.message);
        }

        const signersList = Array.isArray(allSigners) && allSigners.length > 0 ? allSigners : [
          { ...signer, signature_status: "signed" },
        ];

        const pendingCount = signersList.filter(
          (s: any) => s.id !== signer.id && s.signature_status !== "signed",
        ).length;

        if (pendingCount === 0) {
          allSignersCompleted = true;

          // 1. Marcar contrato como assinado em travel_contracts e contracts canônico
          const { data: legacyContractRow } = await supabase
            .from("travel_contracts")
            .update({
              status: "signed",
              signed_at: now,
              updated_at: now,
            })
            .eq("id", signer.contract_id)
            .select("id, store_id, proposal_id, client_name, client_document, destination, total_value_cents, payment_conditions")
            .maybeSingle();

          let canonicalContractRow: any = null;
          if (!legacyContractRow) {
            const { data: updatedCanonical } = await supabase
              .from("contracts")
              .update({
                status: "completed",
                updated_at: now,
              })
              .eq("id", signer.contract_id)
              .select("id, store_id, title, metadata")
              .maybeSingle();
            canonicalContractRow = updatedCanonical;
          }

          const canonicalMeta = (canonicalContractRow?.metadata as Record<string, any>) || {};
          const storeId = legacyContractRow?.store_id || canonicalContractRow?.store_id || canonicalMeta.store_id || (signer as any).store_id;
          const proposalId = legacyContractRow?.proposal_id || canonicalMeta.proposal_id || null;
          const paymentConditionsText = String(legacyContractRow?.payment_conditions || canonicalMeta.payment_conditions || "");
          const totalValueCents = Number(
            legacyContractRow?.total_value_cents ||
              canonicalMeta.total_value_cents ||
              signersList.reduce((acc: number, s: any) => acc + Number(s.share_amount_cents || 0), 0) ||
              0,
          );

          // 2. Localizar viagem vinculada na tabela canônica tourism_trips e destravar status
          let tripRowData: any = null;
          if (storeId && (canonicalMeta.trip_id || proposalId)) {
            let tripQuery = supabase
              .from("tourism_trips")
              .select("id, store_id, source_proposal_id, proposal_id, customer_id, financial_details, operator_name, total_cents, notes")
              .eq("store_id", storeId);

            if (canonicalMeta.trip_id) {
              tripQuery = tripQuery.eq("id", canonicalMeta.trip_id);
            } else if (proposalId) {
              tripQuery = tripQuery.or(`source_proposal_id.eq.${proposalId},proposal_id.eq.${proposalId}`);
            }

            const { data: tripRow, error: tripLookupErr } = await tripQuery.limit(1).maybeSingle();
            if (tripLookupErr) {
              throw new Error("Erro ao localizar viagem vinculada ao contrato: " + tripLookupErr.message);
            }

            if (tripRow?.id) {
              tripRowData = tripRow;
              const { error: tripStatusErr } = await supabase
                .from("tourism_trips")
                .update({
                  status: "confirmed",
                  updated_at: now,
                })
                .eq("id", tripRow.id)
                .eq("store_id", storeId);
              if (tripStatusErr) {
                throw new Error("Erro ao confirmar status da viagem após assinatura: " + tripStatusErr.message);
              }
            }
          }

          // 3. Gerar parcelas do plano contratado em travel_trip_installment_boletos (com channel válido do CHECK)
          if (storeId && tripRowData?.id && totalValueCents > 0) {
            const matchInstallments = paymentConditionsText.match(/(\d+)\s*x/i);
            const installmentsCount = Math.min(
              24,
              Math.max(1, matchInstallments ? parseInt(matchInstallments[1], 10) : 1),
            );
            const perInstallmentCents = Math.floor(totalValueCents / installmentsCount);
            const remainderCents = totalValueCents - perInstallmentCents * installmentsCount;

            const operatorName = String(tripRowData.operator_name || "Agencia");
            const mappedChannel =
              (signer as any).payment_method === "boleto"
                ? "boleto_bancario"
                : (signer as any).payment_method === "credit_card"
                  ? "credit_card"
                  : "agency_pix";

            const boletoRows = Array.from({ length: installmentsCount }, (_, idx) => {
              const dueDate = new Date(Date.now() + (idx + 1) * 30 * 24 * 60 * 60 * 1000)
                .toISOString()
                .slice(0, 10);
              const amountCents = idx === 0 ? perInstallmentCents + remainderCents : perInstallmentCents;
              return {
                store_id: storeId,
                trip_id: tripRowData.id,
                client_profile_id: tripRowData.customer_id || null,
                installment_number: idx + 1,
                total_installments: installmentsCount,
                due_date: dueDate,
                amount_cents: amountCents,
                currency: "BRL",
                operator_slug: operatorName.toLowerCase().replace(/\s+/g, "_"),
                payment_channel: mappedChannel,
                status: "pending",
                customer_notes: `Parcela ${idx + 1}/${installmentsCount} do contrato formalizado`,
              };
            });

            const { error: bolErr } = await supabase
              .from("travel_trip_installment_boletos")
              .upsert(boletoRows, { onConflict: "trip_id,installment_number" });

            if (bolErr) {
              throw new Error("Erro ao gerar parcelas do contrato em boletos: " + bolErr.message);
            }
            generatedBoletosCount = boletoRows.length;
          }

          // 4. Registrar na planilha de vendas usando dados reais de tourism_trips
          if (storeId && totalValueCents > 0) {
            const financialDetails = (tripRowData?.financial_details as Record<string, any>) || {};
            let parsedNotes: Record<string, any> = {};
            if (typeof tripRowData?.notes === "string" && tripRowData.notes.trim().startsWith("{")) {
              try {
                parsedNotes = JSON.parse(tripRowData.notes);
              } catch {
                parsedNotes = {};
              }
            }
            const supplierNetCents =
              Number(financialDetails.operator_net_cents || parsedNotes.cost_cents || 0) > 0
                ? Number(financialDetails.operator_net_cents || parsedNotes.cost_cents)
                : 0;
            const agencyCommissionCents = supplierNetCents > 0 ? Math.max(0, totalValueCents - supplierNetCents) : 0;

            const { data: recordedCommission, error: commissionError } = await supabase
              .from("travel_sales_spreadsheet_rows")
              .insert({
                store_id: storeId,
                trip_id: tripRowData?.id || null,
                contract_id: signer.contract_id,
                client_name: legacyContractRow?.client_name || canonicalMeta.client_name || (signer as any).full_name || "Cliente",
                destination: legacyContractRow?.destination || canonicalMeta.destination || "Pacote Turístico",
                gross_sale_cents: totalValueCents,
                net_commissionable_cents: agencyCommissionCents,
                agent_commission_cents: Number(financialDetails.agent_commission_cents || 0),
                status: "active",
              })
              .select("id")
              .maybeSingle();

            if (commissionError) {
              console.error(
                "[travel-continuous-flow:signContractAsPayer] Falha ao lançar venda na planilha financeira:",
                {
                  contractId: signer.contract_id,
                  message: commissionError.message,
                },
              );
              commissionRecorded = false;
            } else {
              commissionRecorded = Boolean(recordedCommission?.id);
            }

            // Sincronizar também na Ficha Financeira Mestre SSOT
            try {
              const { syncTourismSaleToFinancialSheetServer } = await import("./travel-commissions-unified.functions");
              const payMethod = String((signer as any).payment_method || "").toLowerCase();
              let propInternalPricing: Record<string, any> | null = null;
              if (proposalId) {
                const { data: propRow } = await supabase
                  .from("travel_proposals")
                  .select("pricing, custom_fields")
                  .eq("id", proposalId)
                  .maybeSingle();
                const pObj = (propRow?.pricing && typeof propRow.pricing === "object" ? propRow.pricing : {}) as Record<string, any>;
                const cObj = (propRow?.custom_fields && typeof propRow.custom_fields === "object" ? propRow.custom_fields : {}) as Record<string, any>;
                propInternalPricing = (pObj?.custom_fields?.internal_pricing || pObj?.internal_pricing || cObj?.internal_pricing || null) as Record<string, any> | null;
              }
              await syncTourismSaleToFinancialSheetServer({
                supabase,
                storeId,
                actorProfileId: null,
                contractId: signer.contract_id,
                tripId: tripRowData?.id || null,
                proposalId: proposalId || null,
                sellerProfileId: canonicalMeta.seller_profile_id || (legacyContractRow as any)?.created_by || null,
                clientName: legacyContractRow?.client_name || canonicalMeta.client_name || (signer as any).full_name || "Cliente",
                destination: legacyContractRow?.destination || canonicalMeta.destination || "Pacote Turístico",
                primaryOperator: String(tripRowData?.operator_name || financialDetails.operator_name || "Operadora"),
                locatorCode: String(canonicalMeta.pnr_locator || signer.contract_id.slice(0, 8)),
                internalCode: `CT-${signer.contract_id.slice(0, 6)}`,
                grossSaleCents: totalValueCents,
                operatorTablePriceCents:
                  propInternalPricing?.operator_table_price_cents ||
                  (supplierNetCents > 0 ? supplierNetCents : undefined),
                overPaymentMethod: payMethod === "pix" || payMethod === "cash" ? "pix_direto_agencia" : "operadora_financiado",
                bookingStatus: "confirmada",
                supplierFundedDiscountCents: propInternalPricing?.supplier_funded_discount_cents ?? undefined,
                agencyFundedDiscountCents: propInternalPricing?.agency_funded_discount_cents ?? undefined,
                agentFundedDiscountCents: propInternalPricing?.agent_funded_discount_cents ?? undefined,
                pricingSource: propInternalPricing?.pricing_source ?? null,
                farePricingMode: propInternalPricing?.fare_pricing_mode ?? null,
                supplierNetCents:
                  propInternalPricing?.supplier_net_cents ??
                  (supplierNetCents > 0 ? supplierNetCents : null),
                agencyServiceFeeCents: propInternalPricing?.agency_service_fee_cents ?? null,
                embeddedCommissionPct: propInternalPricing?.embedded_commission_pct ?? null,
                embeddedCommissionCents: propInternalPricing?.embedded_commission_cents ?? null,
                commercialPolicyStatus: propInternalPricing?.policy_status ?? "within_policy",
                discountBreakdown: Array.isArray(propInternalPricing?.discounts) ? propInternalPricing.discounts : [],
              });
            } catch (ssotErr) {
              console.warn("[signContractAsPayer] Aviso ao sincronizar ficha SSOT:", ssotErr);
            }
          }
        }
      }

      return {
        success: true,
        signatureHash,
        allSignersCompleted,
        generatedBoletosCount,
        commissionRecorded,
      };
    },
  );

// ── 3. Livro-Razão de Blindagem Fiscal & Split da Agência ──────────────────────

const RecordTaxShieldSchema = z.object({
  sheetId: z.string().uuid().optional().nullable(),
  tripId: z.string().uuid().optional().nullable(),
  entryCode: z.string().min(3),
  operatorName: z.string().min(2),
  operatorLocator: z.string().min(2),
  clientName: z.string().min(2),
  clientDocument: z.string().optional().nullable(),
  grossOperatorVolumeCents: z.number().int().nonnegative(),
  operatorDirectTransactedCents: z.number().int().nonnegative().default(0),
  agencyRetainedPixCents: z.number().int().nonnegative().default(0),
  agencyGrossTakeRateCents: z.number().int().nonnegative(),
  operatorCostCents: z.number().int().nonnegative(),
  taxableServiceBaseCents: z.number().int().nonnegative(),
  projectedTaxRatePct: z.number().min(0).max(100).default(6.0),
  invoiceStatus: z.enum(["pending", "requested", "issued", "exempt", "cancelled"]).default("pending"),
  invoiceNumber: z.string().optional().nullable(),
  sellerProfileId: z.string().uuid().optional().nullable(),
  sellerCommissionCents: z.number().int().nonnegative().default(0),
  notes: z.string().optional().nullable(),
});

export const recordTaxShieldEntry = createServerFn({ method: "POST" })
  .validator(RecordTaxShieldSchema)
  .handler(async ({ data }): Promise<{ success: boolean; id: string }> => {
    const identity = await requireStaff();
    const supabase = getServerClient();

    if (data.tripId) {
      const { data: tripRow, error: tripErr } = await supabase
        .from("tourism_trips")
        .select("id, store_id")
        .eq("id", data.tripId)
        .maybeSingle();
      if (tripErr || !tripRow) {
        throw new Error("Viagem vinculada não encontrada.");
      }
      assertStoreAccess(identity, STAFF_ROLES, tripRow.store_id);
    }

    const projectedTaxCents = Math.round(
      (data.taxableServiceBaseCents * data.projectedTaxRatePct) / 100,
    );

    const { data: created, error } = await supabase
      .from("travel_tax_shield_ledger")
      .insert({
        store_id: identity.store_id,
        sheet_id: data.sheetId || null,
        trip_id: data.tripId || null,
        entry_code: data.entryCode,
        operator_name: data.operatorName,
        operator_locator: data.operatorLocator,
        client_name: data.clientName,
        client_document: data.clientDocument || null,
        gross_operator_volume_cents: data.grossOperatorVolumeCents,
        operator_direct_transacted_cents: data.operatorDirectTransactedCents,
        agency_retained_pix_cents: data.agencyRetainedPixCents,
        agency_gross_take_rate_cents: data.agencyGrossTakeRateCents,
        operator_cost_cents: data.operatorCostCents,
        taxable_service_base_cents: data.taxableServiceBaseCents,
        projected_tax_rate_pct: data.projectedTaxRatePct,
        projected_tax_cents: projectedTaxCents,
        invoice_status: data.invoiceStatus,
        invoice_number: data.invoiceNumber || null,
        seller_profile_id: data.sellerProfileId || null,
        seller_commission_cents: data.sellerCommissionCents,
        notes: data.notes || null,
      })
      .select("id")
      .single();

    if (error || !created?.id) {
      throw new Error("Erro ao registrar lançamento no livro-razão de blindagem fiscal: " + (error?.message || "ID ausente"));
    }

    return { success: true, id: created.id };
  });

export const listTaxShieldEntries = createServerFn({ method: "GET" })
  .validator(
    z.object({
      invoiceStatus: z.string().optional(),
      search: z.string().optional(),
    }).optional().default({}),
  )
  .handler(async ({ data }): Promise<TravelTaxShieldLedgerDTO[]> => {
    const identity = await requireStaff();
    const supabase = getServerClient();

    let query = supabase
      .from("travel_tax_shield_ledger")
      .select("*")
      .eq("store_id", identity.store_id)
      .order("created_at", { ascending: false });

    if (data.invoiceStatus && data.invoiceStatus !== "all") {
      query = query.eq("invoice_status", data.invoiceStatus);
    }
    if (data.search?.trim()) {
      const q = data.search.trim().replace(/[(),.%*\\]/g, "");
      if (q) {
        query = query.or(`client_name.ilike.%${q}%,operator_locator.ilike.%${q}%,entry_code.ilike.%${q}%`);
      }
    }

    const { data: rows, error } = await query;
    if (error) throw new Error("Erro ao consultar lançamentos fiscais: " + error.message);
    return (rows as TravelTaxShieldLedgerDTO[]) || [];
  });

// ── 4. Fechamento de Competência Imutável ─────────────────────────────────────

export const listMonthlyClosings = createServerFn({ method: "GET" })
  .handler(async (): Promise<TravelMonthlyClosingDTO[]> => {
    const identity = await requireStaff();
    const supabase = getServerClient();

    const { data: rows, error } = await supabase
      .from("travel_monthly_closings")
      .select("*")
      .eq("store_id", identity.store_id)
      .order("competence_month", { ascending: false });

    if (error) throw new Error("Erro ao listar competências mensais: " + error.message);
    return (rows as TravelMonthlyClosingDTO[]) || [];
  });

export const closeMonthlyCompetence = createServerFn({ method: "POST" })
  .validator(z.object({ competenceMonth: z.string().regex(/^\d{4}-\d{2}-01$/) }))
  .handler(async ({ data }): Promise<{ success: boolean }> => {
    const identity = await requireStaff();
    const supabase = getServerClient();

    const { error } = await supabase
      .from("travel_monthly_closings")
      .upsert(
        {
          store_id: identity.store_id,
          competence_month: data.competenceMonth,
          status: "closed",
          closed_at: new Date().toISOString(),
          closed_by_profile_id: identity.id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "store_id, competence_month" },
      );

    if (error) throw new Error("Erro ao travar competência mensal: " + error.message);
    return { success: true };
  });

// ── 5. Catálogo Soberano de Companhias Aéreas & Check-in ─────────────────────

export const listAirlineLinks = createServerFn({ method: "GET" })
  .handler(async (): Promise<TravelAirlineLinkDTO[]> => {
    const anonClient = getAnonServerClient();

    const { data: rows, error } = await anonClient
      .from("travel_airline_links")
      .select("*")
      .eq("is_active", true)
      .order("airline_name", { ascending: true });

    if (error) throw new Error("Erro ao listar companhias aéreas: " + error.message);
    return (rows as TravelAirlineLinkDTO[]) || [];
  });

export const getAirlineLinkByIata = createServerFn({ method: "GET" })
  .validator(z.object({ iataCode: z.string().min(2).max(4) }))
  .handler(async ({ data }): Promise<TravelAirlineLinkDTO | null> => {
    const anonClient = getAnonServerClient();

    const { data: link, error } = await anonClient
      .from("travel_airline_links")
      .select("*")
      .eq("iata_code", data.iataCode.toUpperCase())
      .maybeSingle();

    if (error) throw new Error("Erro ao consultar companhia aérea: " + error.message);
    return (link as TravelAirlineLinkDTO) || null;
  });
