import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getIdentity } from "./identity.functions";

export const createDealProposal = createServerFn({ method: "POST" })
 .validator(
 z.object({
 classifiedId: z.string().uuid().optional(),
 sellerId: z.string().uuid(),
 proposedPriceCents: z.number().int().min(0),
 depositCents: z.number().int().min(0).optional().default(0),
 installmentsCount: z.number().int().min(1).max(60).optional().default(1),
 dealType: z.enum(["sale", "rental", "service", "trade", "travel"]).default("sale"),
 terms: z.string().optional(),
 startDate: z.string().optional(),
 endDate: z.string().optional(),
 nightsCount: z.number().int().min(1).optional(),
 dailyRateCents: z.number().int().min(0).optional(),
 cleaningFeeCents: z.number().int().min(0).optional(),
 totalPriceCents: z.number().int().min(0).optional(),
 guestsCount: z.number().int().min(1).optional(),
 isDirectBooking: z.boolean().optional().default(false),
 customAnswers: z.record(z.any()).optional(),
 structuredSelection: z.record(z.any()).optional(),
 }),
 )
 .handler(async ({ data: input }) => {
 const supabase = getServerClient();
 const identity = await getIdentity();
 if (!identity?.id) throw new Error("Não autenticado");

 if (identity.id === input.sellerId) {
 throw new Error("Você não pode enviar uma proposta para o seu próprio anúncio.");
 }

 let classifiedMeta: { id?: string; title?: string | null; store_id?: string | null; category?: string | null; price_cents?: number | null; attributes?: any } | null = null;
 if (input.classifiedId) {
   const { data: classified, error: classifiedErr } = await supabase
     .from("classifieds")
     .select("id, title, store_id, category, price_cents, attributes, author_profile_id, status")
     .eq("id", input.classifiedId)
     .maybeSingle();
   if (classifiedErr || !classified) throw new Error("Anúncio não encontrado.");
   if (classified.author_profile_id !== input.sellerId) {
     throw new Error("O vendedor não corresponde ao proprietário do anúncio.");
   }
   if (["archived", "removed", "completed"].includes(String(classified.status))) {
     throw new Error("Este anúncio não aceita novas negociações.");
   }
   classifiedMeta = classified;
 }

 const isDirect = input.isDirectBooking || false;
 let authoritativeTotalCents = input.totalPriceCents || input.proposedPriceCents;
 let authoritativeDailyRateCents = input.dailyRateCents || null;
 let authoritativeCleaningFeeCents = input.cleaningFeeCents || 0;

 if (isDirect) {
   if (!classifiedMeta) {
     throw new Error("Reserva direta exige um anúncio válido vinculado.");
   }
   const clsAttrs = ((classifiedMeta.attributes || {}) as Record<string, any>) || {};
   if (clsAttrs.allow_instant_booking === false || clsAttrs.instant_booking === false) {
     throw new Error("Este anúncio não aceita reserva instantânea sem aprovação.");
   }

   const nights = Math.max(1, input.nightsCount || 1);
   const catalogDailyRate = Number(clsAttrs.daily_rate_cents ?? clsAttrs.diaria_cents ?? 0);
   const catalogCleaningFee = Number(clsAttrs.cleaning_fee_cents ?? clsAttrs.taxa_limpeza_cents ?? 0);
   const catalogBasePrice = Number(classifiedMeta.price_cents ?? clsAttrs.price_cents ?? 0);

   if (input.dealType === "rental" && catalogDailyRate > 0) {
     const expectedTotal = catalogDailyRate * nights + Math.max(0, catalogCleaningFee);
     if (authoritativeTotalCents < expectedTotal) {
       throw new Error("Valor da reserva direta inferior à tarifa cadastrada no anúncio.");
     }
     authoritativeDailyRateCents = catalogDailyRate;
     authoritativeCleaningFeeCents = Math.max(0, catalogCleaningFee);
     authoritativeTotalCents = Math.max(authoritativeTotalCents, expectedTotal);
   } else if (catalogBasePrice > 0) {
     if (authoritativeTotalCents < catalogBasePrice) {
       throw new Error("Valor da reserva direta inferior ao preço cadastrado no anúncio.");
     }
     authoritativeTotalCents = Math.max(authoritativeTotalCents, catalogBasePrice);
   } else {
     throw new Error("Anúncio sem preço definido não permite reserva instantânea.");
   }
 }

 const initialStatus = isDirect ? "accepted" : "negotiating";

 const { data: deal, error } = await supabase
 .from("deals")
 .insert({
 classified_id: input.classifiedId,
 buyer_id: identity.id,
 seller_id: input.sellerId,
 proposed_price_cents: authoritativeTotalCents,
 deposit_cents: input.depositCents,
 installments_count: input.installmentsCount,
 deal_type: input.dealType === "travel" ? "sale" : input.dealType,
 terms: input.terms,
 start_date: input.startDate ? new Date(input.startDate).toISOString() : null,
 end_date: input.endDate ? new Date(input.endDate).toISOString() : null,
 nights_count: input.nightsCount || 1,
 daily_rate_cents: authoritativeDailyRateCents,
 cleaning_fee_cents: authoritativeCleaningFeeCents,
 total_price_cents: authoritativeTotalCents,
 guests_count: input.guestsCount || 1,
 is_direct_booking: isDirect,
 booking_status: isDirect ? "confirmed" : "pending",
 status: initialStatus,
 })
 .select()
 .single();

 if (error) {
 console.error("[deals] Error creating deal proposal:", error);
 throw new Error("Erro ao registrar proposta ou reserva.");
 }

 // Registra evento de proposta ou reserva inicial com respostas estruturadas
 await supabase.from("deal_events").insert({
 deal_id: deal.id,
 sender_id: identity.id,
 event_type: isDirect ? "direct_booking" : "proposal",
 payload: {
 price_cents: input.totalPriceCents || input.proposedPriceCents,
 nights: input.nightsCount,
 start_date: input.startDate,
 end_date: input.endDate,
 guests: input.guestsCount,
 installments: input.installmentsCount,
 terms: input.terms,
 is_direct: isDirect,
 custom_answers: input.customAnswers || {},
 structured_selection: input.structuredSelection || {},
 },
 });

 // Espelha automaticamente no CRM Kanban (leads_crm + customers_crm) se o anuncio pertence a uma loja
 let ingestedLeadId: string | null = null;
 if (classifiedMeta?.store_id) {
   try {
     const { data: buyerProfile } = await supabase
       .from("profiles")
       .select("full_name, phone, cpf")
       .eq("id", identity.id)
       .maybeSingle();
     const { ingestOmnichannelLead } = await import("./omnichannel-lead-ingestion");
     const sel = (input.structuredSelection && typeof input.structuredSelection === "object"
       ? input.structuredSelection
       : {}) as Record<string, any>;
     const ingested = await ingestOmnichannelLead(supabase, {
       storeId: classifiedMeta.store_id,
       source: isDirect ? "classified_booking" : "classified_deal",
       sourceDetail: classifiedMeta.title || "Anuncio Vitrine",
       fullName: buyerProfile?.full_name || "Cliente Autenticado",
       phone: buyerProfile?.phone || null,
       email: (identity as any)?.email || null,
       document: buyerProfile?.cpf || null,
       destination:
         (classifiedMeta.attributes as any)?.destination ||
         (classifiedMeta.attributes as any)?.travel_package?.destination ||
         classifiedMeta.title ||
         null,
       travelStart: input.startDate || sel.departure_date || null,
       travelEnd: input.endDate || sel.return_date || null,
       paxCount: input.guestsCount || 1,
       paxAdults: input.guestsCount || 1,
       estimatedValueCents: input.totalPriceCents || input.proposedPriceCents,
       message: input.terms || null,
       status: "negotiation",
       sourceDealId: deal.id,
       sourceListingId: input.classifiedId || null,
       sourceListingOrigin: "classified",
       sourceListingTitle: classifiedMeta.title || null,
       departureOption: sel.departure_option || null,
       boardingPoint: sel.boarding_point || null,
       customFields: {
         ...(input.customAnswers || {}),
         ...(input.structuredSelection || {}),
         installments_count: input.installmentsCount,
         deposit_cents: input.depositCents,
         classified_category: classifiedMeta.category || null,
       },
     });
     ingestedLeadId = ingested.leadId;
   } catch (crmErr) {
     console.warn("[deals] Aviso ao espelhar deal no leads_crm:", crmErr);
   }
 }

 // Abre canal de conversa P2P entre comprador e vendedor automaticamente
 // (idempotente: reutiliza thread existente se já houver um entre os dois)
 try {
 const { data: existingThread } = await supabase
 .from("chat_threads")
 .select("id")
 .or(
 `and(customer_id.eq.${identity.id},recipient_profile_id.eq.${input.sellerId}),and(customer_id.eq.${input.sellerId},recipient_profile_id.eq.${identity.id})`
 )
 .maybeSingle();

 let threadId: string | undefined = existingThread?.id;

 if (!threadId) {
 const { data: newThread } = await supabase
 .from("chat_threads")
 .insert({
 store_id: null,
 customer_id: identity.id,
 recipient_profile_id: input.sellerId,
 thread_type: "direct_p2p",
 subject: `Negociação #${deal.id.slice(0, 6).toUpperCase()}`,
 status: "open",
 })
 .select()
 .single();
 threadId = newThread?.id;
 }

 if (threadId) {
 const priceFmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
 (input.totalPriceCents || input.proposedPriceCents) / 100
 );
 const msgText = isDirect
 ? ` Reserva confirmada — ${priceFmt}${input.nightsCount ? ` · ${input.nightsCount} noites` : ""}${input.startDate ? ` · Check-in: ${input.startDate}` : ""}`
 : ` Proposta enviada — ${priceFmt}${input.installmentsCount && input.installmentsCount > 1 ? ` em ${input.installmentsCount}x` : " à vista"}${input.terms ? `\n"${input.terms.slice(0, 120)}"` : ""}`;

 await supabase.from("chat_messages").insert({
 thread_id: threadId,
 message: msgText,
 message_type: "text",
 payload: { deal_id: deal.id, classified_id: input.classifiedId },
 is_staff_reply: false,
 sender_id: identity.id,
 });
 }
 } catch (chatErr) {
 // Erro no chat não deve bloquear a criação do deal — log apenas
 console.warn("[deals] Falha ao criar thread de conversa P2P:", chatErr);
 }

 return { ...deal, lead_id: ingestedLeadId, chat_thread_id: undefined };
 });

export const respondToDealProposal = createServerFn({ method: "POST" })
 .validator(
 z.object({
 dealId: z.string().uuid(),
 action: z.enum(["accept", "reject", "counter_proposal", "cancel", "confirm_dates", "complete"]),
 counterPriceCents: z.number().int().min(0).optional(),
 message: z.string().optional(),
 }),
 )
 .handler(async ({ data: input }) => {
 const supabase = getServerClient();
 const identity = await getIdentity();
 if (!identity?.id) throw new Error("Não autenticado");

 const { data: deal, error: fetchErr } = await supabase
 .from("deals")
 .select("*")
 .eq("id", input.dealId)
 .single();

 if (fetchErr || !deal) throw new Error("Negociação não encontrada.");

 if (deal.buyer_id !== identity.id && deal.seller_id !== identity.id) {
 throw new Error("Acesso negado a esta negociação.");
 }

 if (["rejected", "cancelled", "completed"].includes(String(deal.status))) {
   throw new Error("Esta negociação já está encerrada.");
 }
 if (input.action === "counter_proposal" && deal.status !== "negotiating") {
   throw new Error("Contrapropostas só podem ser feitas durante a negociação.");
 }
 if ((input.action === "accept" || input.action === "confirm_dates") && !["negotiating", "accepted"].includes(String(deal.status))) {
   throw new Error("A negociação não está em uma fase que aceite confirmação.");
 }
 if (input.action === "accept" || input.action === "confirm_dates") {
   const { data: lastPriceEvent } = await supabase
     .from("deal_events")
     .select("sender_id, event_type")
     .eq("deal_id", deal.id)
     .in("event_type", ["proposal", "counter_proposal"])
     .order("created_at", { ascending: false })
     .limit(1)
     .maybeSingle();
   if (lastPriceEvent?.sender_id === identity.id) {
     throw new Error("Aguarde a contraparte responder à última proposta enviada.");
   }
   if (!lastPriceEvent && deal.seller_id !== identity.id) {
     throw new Error("Somente o anunciante pode aceitar a proposta inicial.");
   }
 }
 if (input.action === "complete" && !["accepted", "negotiating"].includes(String(deal.status))) {
   throw new Error("Somente negociações aceitas podem ser concluídas.");
 }

 let nextStatus = deal.status;
 let nextBookingStatus = deal.booking_status;

 if (input.action === "accept" || input.action === "confirm_dates") {
 nextStatus = "accepted";
 nextBookingStatus = "confirmed";
 } else if (input.action === "reject") {
 nextStatus = "rejected";
 nextBookingStatus = "cancelled";
 } else if (input.action === "cancel") {
 nextStatus = "cancelled";
 nextBookingStatus = "cancelled";
 } else if (input.action === "complete") {
 nextStatus = "completed";
 nextBookingStatus = "completed";
 }

 // Transição Atômica de Aceite de Negociação (Proteção Anti-Concorrência em Classificados)
 if (input.action === "accept") {
 const { data: atomicRes, error: rpcErr } = await supabase.rpc("accept_deal_proposal_atomic", {
 p_deal_id: deal.id,
 p_sender_id: identity.id,
 p_message: input.message || null,
 p_counter_price_cents: input.counterPriceCents || null,
 });

 if (!rpcErr && atomicRes && (atomicRes as any).success) {
 return { success: true, deal: { ...deal, status: "accepted" } };
 }
 if (rpcErr || (atomicRes && !(atomicRes as any).success)) {
 throw new Error(
 (atomicRes as any)?.message ||
 rpcErr?.message ||
 "Não foi possível aceitar a proposta. O anúncio pode já estar reservado por outra negociação."
 );
 }
 }

 const updatePayload: Record<string, any> = {
 status: nextStatus,
 booking_status: nextBookingStatus,
 updated_at: new Date().toISOString(),
 };

 if (input.action === "counter_proposal" && input.counterPriceCents !== undefined) {
 updatePayload.proposed_price_cents = input.counterPriceCents;
 }

 const { data: updatedDeal, error: updateErr } = await supabase
 .from("deals")
 .update(updatePayload)
 .eq("id", deal.id)
 .select()
 .single();

 if (updateErr) throw new Error("Erro ao atualizar negociação.");

  // Capability 4 (ROADMAP): Sincronização de Estado de Inventário do Anúncio
  if (deal.classified_id) {
    let adNextStatus: string | null = null;
    if (input.action === "accept" || input.action === "confirm_dates") {
      adNextStatus = "reserved";
    } else if (input.action === "complete") {
      adNextStatus = "completed";
    } else if (input.action === "reject" || input.action === "cancel") {
      adNextStatus = "active";
    }

    if (adNextStatus) {
      await Promise.resolve(
        supabase
          .from("classifieds")
          .update({ status: adNextStatus, updated_at: new Date().toISOString() })
          .eq("id", deal.classified_id)
      ).catch((e: any) => console.warn("[deals] Falha ao sincronizar status do classificado:", e?.message));
    }

    // Propagação / estorno de comissão quando negociação de loja é concluída ou cancelada
    if (nextStatus === "completed" || nextStatus === "cancelled") {
      try {
        const { data: adStore } = await supabase
          .from("classifieds")
          .select("store_id")
          .eq("id", deal.classified_id)
          .maybeSingle();

        if (adStore?.store_id && deal.seller_id) {
          if (nextStatus === "completed") {
            const { recordTransactionalCommissionServer } = await import("@/services/commission-orchestrator.server");
            const dealAmountCents = Math.max(
              0,
              Number((updatedDeal as any)?.proposed_price_cents ?? (deal as any)?.proposed_price_cents ?? 0),
            );
            await recordTransactionalCommissionServer(supabase, {
              storeId: adStore.store_id,
              employeeId: deal.seller_id,
              sourceType: "deal",
              sourceId: deal.id,
              grossBaseCents: dealAmountCents,
              actorId: identity.id,
              actorRole: identity.role ?? "seller",
              idempotencyKey: `deal:${deal.id}:${deal.seller_id}`,
              metadata: { classified_id: deal.classified_id },
            });
          } else if (nextStatus === "cancelled") {
            const { reverseTransactionalCommissionsServer } = await import("@/services/commission-orchestrator.server");
            await reverseTransactionalCommissionsServer(supabase, {
              storeId: adStore.store_id,
              sourceType: "deal",
              sourceId: deal.id,
              reason: input.message || "Negociação cancelada.",
              actorId: identity.id,
              actorRole: identity.role ?? "seller",
            });
          }
        }
      } catch (dealCommErr) {
        console.warn("[deals] Falha ao sincronizar comissão da negociação:", dealCommErr);
      }
    }
  }


 // Registra o evento de resposta
 await supabase.from("deal_events").insert({
 deal_id: deal.id,
 sender_id: identity.id,
 event_type: input.action,
 payload: {
 message: input.message,
 counter_price: input.counterPriceCents,
 },
 });

  // Notifica no canal de chat P2P da negociação (Turn 6)
  try {
    const otherPartyId = deal.buyer_id === identity.id ? deal.seller_id : deal.buyer_id;
    const { data: thread } = await supabase
      .from("chat_threads")
      .select("id")
      .or(
        `and(customer_id.eq.${identity.id},recipient_profile_id.eq.${otherPartyId}),and(customer_id.eq.${otherPartyId},recipient_profile_id.eq.${identity.id})`
      )
      .maybeSingle();

    if (thread?.id) {
      let notifText = "";
      if (input.action === "counter_proposal" && input.counterPriceCents) {
        const formatted = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
          input.counterPriceCents / 100
        );
        notifText = ` Contraproposta: ${formatted}${input.message ? ` — "${input.message}"` : ""}`;
      } else if (input.action === "accept" || input.action === "confirm_dates") {
        notifText = ` Proposta aceita! O acordo foi formalizado na plataforma.`;
      } else if (input.action === "reject") {
        notifText = ` Proposta recusada.`;
      } else if (input.action === "complete") {
        notifText = ` Recebimento confirmado! Negociação concluída com sucesso.`;
      } else if (input.action === "cancel") {
        notifText = `️ Proposta cancelada.`;
      }

      if (notifText) {
        await supabase.from("chat_messages").insert({
          thread_id: thread.id,
          message: notifText,
          message_type: "text",
          payload: { deal_id: deal.id, action: input.action },
          is_staff_reply: false,
          sender_id: identity.id,
        });
      }
    }
  } catch (chatErr) {
    console.warn("[deals] Falha ao notificar atualização no chat P2P:", chatErr);
  }

 return updatedDeal;
 });

export const getDealsByUser = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getIdentity();
  if (!identity?.id) throw new Error("Não autenticado");

  const { data: deals, error } = await supabase
    .from("deals")
    .select(
      `
      *,
      classified:classified_id (id, title, category, images, location_name),
      buyer:buyer_id (id, full_name, avatar_url),
      seller:seller_id (id, full_name, avatar_url)
      `,
    )
    .or(`buyer_id.eq.${identity.id},seller_id.eq.${identity.id}`)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error("[deals] getDealsByUser error:", error);
    throw new Error("Erro ao listar negociações.");
  }

  const dealList = deals || [];
  if (dealList.length === 0) return [];

  // Reconciliação segura de contratos e carnês sem risco de quebra de relacionamento PostgREST
  try {
    const dealIds = dealList.map((d: any) => d.id);
    const [recRes, conRes] = await Promise.all([
      supabase.from("receivables").select("id, deal_id, status, installments_count, total_cents").in("deal_id", dealIds),
      supabase.from("contracts").select("id, deal_id, status").in("deal_id", dealIds),
    ]);

    const recMap = new Map();
    (recRes.data || []).forEach((r: any) => recMap.set(r.deal_id, r));

    const conMap = new Map();
    (conRes.data || []).forEach((c: any) => conMap.set(c.deal_id, c));

    return dealList.map((d: any) => ({
      ...d,
      receivable: recMap.get(d.id) || null,
      contract: conMap.get(d.id) || null,
    }));
  } catch (enrichErr) {
    console.warn("[deals] Falha ao enriquecer deals com contratos/carnês:", enrichErr);
    return dealList;
  }
});

export const getDealById = createServerFn({ method: "GET" })
 .validator(z.string().uuid())
 .handler(async ({ data: dealId }) => {
 const supabase = getServerClient();
 const identity = await getIdentity();
 if (!identity?.id) throw new Error("Não autenticado");

 const { data: deal, error } = await supabase
 .from("deals")
 .select(
 `
 *,
 classified:classified_id (id, title, category, images, location_name),
 buyer:buyer_id (id, full_name, avatar_url),
 seller:seller_id (id, full_name, avatar_url)
 `,
 )
 .eq("id", dealId)
 .single();

 if (error || !deal) throw new Error("Negociação não encontrada.");

 if (deal.buyer_id !== identity.id && deal.seller_id !== identity.id) {
 throw new Error("Acesso negado.");
 }

 const { data: events } = await supabase
 .from("deal_events")
 .select(
 `
 *,
 sender:sender_id (id, full_name, avatar_url)
 `,
 )
 .eq("deal_id", dealId)
 .order("created_at", { ascending: true });

 return { deal, events: events || [] };
 });

export const getClassifiedBookedDates = createServerFn({ method: "GET" })
  .validator(z.object({ classifiedId: z.string().uuid() }))
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const now = new Date();
    now.setHours(0, 0, 0, 0);

    const { data: deals, error } = await supabase
      .from("deals")
      .select("id, start_date, end_date, booking_status, status")
      .eq("classified_id", input.classifiedId)
      .in("status", ["accepted", "completed"])
      .gte("end_date", now.toISOString())
      .not("start_date", "is", null)
      .not("end_date", "is", null);

    if (error) {
      console.warn("[deals] Error fetching booked dates:", error);
      return [];
    }

    return (deals || []).map((d: any) => ({
      startDate: d.start_date ? d.start_date.split("T")[0] : "",
      endDate: d.end_date ? d.end_date.split("T")[0] : "",
    }));
  });


export const generateCarneFromDeal = createServerFn({ method: "POST" })
  .validator(
    z.object({
      dealId: z.string().uuid(),
      firstDueDate: z.string().optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getIdentity();
    if (!identity?.id) throw new Error("Não autenticado");

    const { data: deal, error: dErr } = await supabase
      .from("deals")
      .select(`
        *,
        classified:classified_id (id, title)
      `)
      .eq("id", input.dealId)
      .single();

    if (dErr || !deal) throw new Error("Negociação não encontrada.");

    if (deal.buyer_id !== identity.id && deal.seller_id !== identity.id) {
      throw new Error("Acesso negado a esta negociação.");
    }

    // Verifica se já existe um recebível emitido para este deal
    const { data: existingRec } = await supabase
      .from("receivables")
      .select("id, title, status, installments_count, total_cents")
      .eq("deal_id", deal.id)
      .maybeSingle();

    if (existingRec) {
      return existingRec;
    }

    const installmentsCount = deal.installments_count && deal.installments_count > 0 ? deal.installments_count : 1;
    const totalCents = deal.total_price_cents || deal.proposed_price_cents || 0;
    const baseInstallmentCents = Math.floor(totalCents / installmentsCount);
    const remainderCents = totalCents - (baseInstallmentCents * installmentsCount);

    const firstDate = input.firstDueDate ? new Date(input.firstDueDate) : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    // Insere receivable
    const { data: receivable, error: recErr } = await supabase
      .from("receivables")
      .insert({
        deal_id: deal.id,
        creditor_id: deal.seller_id,
        debtor_id: deal.buyer_id,
        title: `Carnê — ${(deal.classified as any)?.title || "Negociação P2P"}`,
        total_cents: totalCents,
        installments_count: installmentsCount,
        status: "active",
      })
      .select()
      .single();

    if (recErr || !receivable) {
      console.error("[deals] generateCarneFromDeal error:", recErr);
      throw new Error("Erro ao emitir carnê para negociação.");
    }

    // Gera parcelas
    const installmentsToInsert = [];
    for (let i = 1; i <= installmentsCount; i++) {
      const dueDate = new Date(firstDate);
      dueDate.setMonth(dueDate.getMonth() + (i - 1));
      const amount = i === 1 ? baseInstallmentCents + remainderCents : baseInstallmentCents;

      installmentsToInsert.push({
        receivable_id: receivable.id,
        installment_number: i,
        amount_cents: amount,
        due_date: dueDate.toISOString(),
        status: "pending",
      });
    }

    await supabase.from("receivable_installments").insert(installmentsToInsert);

    // Registra evento de carnê gerado no histórico do deal
    await supabase.from("deal_events").insert({
      deal_id: deal.id,
      sender_id: identity.id,
      event_type: "carne_created",
      payload: {
        receivable_id: receivable.id,
        installments_count: installmentsCount,
        total_cents: totalCents,
      },
    });

    // Notifica devedor/comprador
    try {
      await supabase.from("notifications").insert({
        user_id: deal.buyer_id,
        type: "carne_created",
        title: "Carnê Emitido para Negociação",
        message: `O carnê de ${installmentsCount}x parcelas referente a "${(deal.classified as any)?.title || "sua negociação"}" já está disponível para acompanhamento.`,
        link_url: "/conta/carnes",
      });
    } catch (notifErr) {
      console.warn("[deals] Falha ao notificar comprador sobre carnê:", notifErr);
    }

    return receivable;
  });
