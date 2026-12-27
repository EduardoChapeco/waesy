/**
 * multi-domain-payment-settlement.service.ts — Liquidação Server-Side Multi-Domínio de Webhooks de Pagamento
 * 
 * Normativa: SPEC-PAGAMENTOS-GATEWAY, AGENTS.md B.5, B.25, EARS-06
 * Suporta liquidação e pós-processamento atômico para:
 * 1. Orders (Catálogo / E-commerce físico)
 * 2. Travel Proposals (Propostas / Cotações do Estúdio e Vitrine)
 * 3. Tourism Trips / Excursions (Viagens e Bloqueios de Excursão)
 * 4. Receivables (Faturas / Carnês Digitais)
 */

import { getServerClient } from "@/lib/supabase";
import { emitFinancialEvent } from "./financial-event-bus.service";

export interface UniversalWebhookPaymentInput {
  provider: string;
  eventId: string;
  providerRef: string;
  referenceId: string | null;
  status: string;
  amountCents: number;
  payload: Record<string, any>;
}

export interface UniversalWebhookPaymentResult {
  status: "processed" | "already_processed" | "not_handled";
  domain: "orders" | "proposals" | "tourism_trips" | "receivables" | "platform_invoices" | "unknown";
  paymentId?: string;
  referenceId?: string | null;
  message?: string;
}

export async function processMultiDomainPaymentWebhook(
  input: UniversalWebhookPaymentInput,
): Promise<UniversalWebhookPaymentResult> {
  const db = getServerClient();
  const { provider, eventId, providerRef, referenceId, status, amountCents, payload } = input;
  const isPaid = ["approved", "paid", "confirmed", "succeeded"].includes(status.toLowerCase());
  const isFailed = ["rejected", "cancelled", "canceled", "failed"].includes(status.toLowerCase());

  // 1. Tenta identificar se a referência corresponde explicitamente ou implicitamente a um domínio
  const ref = (referenceId || "").trim();

  // ── Domínio 1: Proposta Turística (proposal:*, prop_*, ou UUID em travel_proposals) ──
  const isProposalRef = ref.startsWith("proposal:") || ref.startsWith("prop_");
  let proposalId: string | null = null;
  if (isProposalRef) {
    proposalId = ref.replace(/^proposal:/, "");
  } else if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref)) {
    const { data: propCheck } = await db
      .from("travel_proposals")
      .select("id")
      .eq("id", ref)
      .maybeSingle();
    if (propCheck?.id) proposalId = propCheck.id;
  } else if (ref.length > 5) {
    const { data: propTokenCheck } = await db
      .from("travel_proposals")
      .select("id")
      .eq("public_token", ref)
      .maybeSingle();
    if (propTokenCheck?.id) proposalId = propTokenCheck.id;
  }

  if (proposalId) {
    const { data: proposal } = await db
      .from("travel_proposals")
      .select("id, store_id, lead_id, customer_id, title, destination_city, pricing, status, acceptance_status")
      .eq("id", proposalId)
      .maybeSingle();

    if (proposal) {
      if (isPaid) {
        if (proposal.status === "approved" && proposal.acceptance_status === "accepted") {
          return {
            status: "already_processed",
            domain: "proposals",
            referenceId: proposal.id,
            message: `Proposta ${proposal.id} já liquidada anteriormente (${provider}/${eventId}).`,
          };
        }
        const expectedTotalCents = Number((proposal.pricing as any)?.total_cents || 0);
        const expectedDepositCents = Number((proposal.pricing as any)?.deposit_cents || 0);
        const minAcceptableCents = expectedDepositCents > 0 ? expectedDepositCents : expectedTotalCents;
        if (minAcceptableCents > 0 && amountCents < minAcceptableCents) {
          return {
            status: "not_handled",
            domain: "proposals",
            referenceId: proposal.id,
            message: `Valor recebido (${amountCents}) abaixo do mínimo esperado (${minAcceptableCents}) para ${provider}/${eventId}.`,
          };
        }
        // Marca proposta como aprovada e aceite confirmado
        await db
          .from("travel_proposals")
          .update({
            status: "approved",
            acceptance_status: "accepted",
            updated_at: new Date().toISOString(),
          })
          .eq("id", proposal.id);

        // Se vinculado ao CRM, avança Lead para 'won' e dispara Purchase CAPI / Google Data Manager
        if (proposal.lead_id) {
          const { data: leadRow } = await db
            .from("leads_crm")
            .select("email, phone, full_name, custom_fields")
            .eq("id", proposal.lead_id)
            .maybeSingle();

          const prevCustom =
            leadRow?.custom_fields && typeof leadRow.custom_fields === "object"
              ? (leadRow.custom_fields as Record<string, any>)
              : {};
          await db
            .from("leads_crm")
            .update({
              status: "won",
              pipeline_stage: "won",
              custom_fields: {
                ...prevCustom,
                kanban_stage_key: "won",
                kanban_stage_purpose: "won",
                online_payment: {
                  provider,
                  provider_ref: providerRef,
                  amount_cents: amountCents,
                  paid_at: new Date().toISOString(),
                },
              },
              updated_at: new Date().toISOString(),
            })
            .eq("id", proposal.lead_id);

          try {
            const { dispatchServerSidePixelConversion } = await import("./omnichannel-attribution.server");
            await dispatchServerSidePixelConversion(db, {
              storeId: proposal.store_id,
              eventName: "Purchase",
              eventId: `purchase_proposal_${proposal.id}`,
              eventSource: "payment_webhook_proposal",
              actionSource: "system_generated",
              metaLeadgenId: prevCustom.meta_leadgen_id || prevCustom.attribution?.meta_leadgen_id || null,
              leadId: proposal.lead_id,
              externalId: (proposal as any).customer_id || proposal.lead_id,
              email: leadRow?.email || null,
              phone: leadRow?.phone || null,
              fullName: leadRow?.full_name || null,
              fbp: prevCustom.fbp || prevCustom.attribution?.fbp || null,
              fbc: prevCustom.fbc || prevCustom.attribution?.fbc || null,
              gclid: prevCustom.gclid || prevCustom.attribution?.gclid || null,
              gbraid: prevCustom.gbraid || prevCustom.attribution?.gbraid || null,
              wbraid: prevCustom.wbraid || prevCustom.attribution?.wbraid || null,
              ctwaClid: prevCustom.ctwa_clid || prevCustom.attribution?.ctwa_clid || null,
              clientIpAddress: prevCustom.ip_address || prevCustom.client_ip_address || null,
              clientUserAgent: prevCustom.user_agent || prevCustom.client_user_agent || null,
              campaignId: prevCustom.campaign_id || prevCustom.meta_campaign_id || null,
              adId: prevCustom.ad_id || prevCustom.meta_ad_id || null,
              customData: {
                value: amountCents / 100,
                currency: "BRL",
                proposal_id: proposal.id,
                ...(prevCustom.group_id || prevCustom.group_membership?.group_id
                  ? { group_id: prevCustom.group_id || prevCustom.group_membership?.group_id }
                  : {}),
              },
            });
            const { stopActiveCadencesForContact } = await import("./marketing-cadence.server");
            await stopActiveCadencesForContact(db, {
              storeId: proposal.store_id,
              leadId: proposal.lead_id,
              phone: leadRow?.phone || null,
              reason: "stopped_by_conversion",
            });
            const { recordGroupMemberPurchaseRevenue } = await import("./whatsapp-group-lifecycle.server");
            await recordGroupMemberPurchaseRevenue(db, {
              storeId: proposal.store_id,
              customerId: (proposal as any).customer_id || null,
              leadId: proposal.lead_id,
              phone: leadRow?.phone || null,
              amountCents,
            });
          } catch {
            // Telemetria e pausa de cadencia nao-bloqueantes na liquidacao financeira
          }
        }

        // Atualiza contrato pendente para 'completed' (valor válido do CHECK de contracts)
        await db
          .from("contracts")
          .update({
            status: "completed",
            updated_at: new Date().toISOString(),
          })
          .eq("store_id", proposal.store_id)
          .eq("metadata->>proposal_id", proposal.id);

        // Atualiza ou insere transação confirmada em financial_transactions (enum revenue_sale)
        const { data: existingTx } = await db
          .from("financial_transactions")
          .select("id")
          .eq("store_id", proposal.store_id)
          .eq("metadata->>proposal_id", proposal.id)
          .maybeSingle();

        const txMetadata = {
          provider,
          provider_ref: providerRef,
          webhook_event_id: eventId,
          proposal_id: proposal.id,
          gateway_payload: payload,
        };
        if (existingTx?.id) {
          await db
            .from("financial_transactions")
            .update({
              status: "confirmed",
              amount_cents: amountCents,
              payment_method: provider,
              metadata: txMetadata,
              updated_at: new Date().toISOString(),
            })
            .eq("id", existingTx.id);
        } else {
          const { error: finErr } = await db.from("financial_transactions").insert({
            store_id: proposal.store_id,
            type: "revenue_sale",
            amount_cents: amountCents,
            category: "tourism_sales",
            description: `Pagamento Online Aprovado: Proposta ${proposal.title || proposal.destination_city || ""} (${providerRef})`,
            reference_date: new Date().toISOString().slice(0, 10),
          });
          if (finErr) {
            console.error("[multi-domain-payment-settlement] financial_transactions insert error:", finErr);
          }
        }

        // Emite evento no barramento financeiro unificado se houver cliente
        if (proposal.customer_id) {
          await emitFinancialEvent({
            profileId: proposal.customer_id,
            sourceDomain: "TOURISM",
            sourceEntityId: proposal.id,
            eventType: "PAYMENT_CONFIRMED",
            direction: "INCOMING",
            amountCents,
            description: `Pagamento da Proposta: ${proposal.title || "Pacote Turístico"}`,
            status: "COMPLETED",
            metadata: { provider, providerRef, eventId },
          });
        }
      }

      return {
        status: "processed",
        domain: "proposals",
        referenceId: proposal.id,
        message: `Pagamento de proposta turística processado com sucesso (${status}).`,
      };
    }
  }

  // ── Domínio 2: Excursão / Viagem (trip:*, tour:*, EXC-*, ou UUID em tourism_trips) ──
  const isTripRef = ref.startsWith("trip:") || ref.startsWith("tour:") || ref.startsWith("EXC-");
  let tripId: string | null = null;
  if (isTripRef) {
    const rawCode = ref.replace(/^(trip:|tour:)/, "").replace(/[^a-zA-Z0-9_-]/g, "");
    const isCodeUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawCode);
    const tripQuery = db.from("tourism_trips").select("id");
    const { data: tripFound } = isCodeUuid
      ? await tripQuery.eq("id", rawCode).maybeSingle()
      : await tripQuery.eq("trip_number", rawCode).maybeSingle();
    if (tripFound?.id) tripId = tripFound.id;
  } else if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref)) {
    const { data: tripCheck } = await db
      .from("tourism_trips")
      .select("id")
      .eq("id", ref)
      .maybeSingle();
    if (tripCheck?.id) tripId = tripCheck.id;
  }

  if (tripId) {
    const { data: trip } = await db
      .from("tourism_trips")
      .select("id, store_id, customer_id, title, trip_number, total_cents, portal_content")
      .eq("id", tripId)
      .maybeSingle();

    if (trip) {
      if (isPaid) {
        const portal = trip.portal_content && typeof trip.portal_content === "object" ? trip.portal_content : {};
        if ((portal as any).payment_status === "paid") {
          return {
            status: "already_processed",
            domain: "tourism_trips",
            referenceId: trip.id,
            message: `Viagem ${trip.id} já liquidada anteriormente (${provider}/${eventId}).`,
          };
        }
        const expectedDepositCents = Number((portal as any).deposit_cents || 0);
        const expectedTotalCents = Number((trip as any).total_cents || 0);
        const isPartialDeposit = expectedDepositCents > 0 && amountCents >= expectedDepositCents && amountCents < expectedTotalCents;
        if (expectedTotalCents > 0 && amountCents < (expectedDepositCents > 0 ? expectedDepositCents : expectedTotalCents)) {
          return {
            status: "not_handled",
            domain: "tourism_trips",
            referenceId: trip.id,
            message: `Valor recebido (${amountCents}) insuficiente para liquidação da viagem (${provider}/${eventId}).`,
          };
        }
        const nextPaymentStatus = isPartialDeposit ? "partial" : "paid";
        await db
          .from("tourism_trips")
          .update({
            status: "confirmed",
            portal_content: {
              ...portal,
              payment_status: nextPaymentStatus,
              paid_amount_cents: amountCents,
              paid_at: new Date().toISOString(),
              gateway_ref: providerRef,
            },
            updated_at: new Date().toISOString(),
          })
          .eq("id", trip.id);

        await db
          .from("financial_transactions")
          .update({ status: "confirmed", updated_at: new Date().toISOString() })
          .eq("store_id", trip.store_id)
          .eq("metadata->>trip_id", trip.id);
      }

      return {
        status: "processed",
        domain: "tourism_trips",
        referenceId: trip.id,
        message: `Pagamento de viagem/excursão processado com sucesso (${status}).`,
      };
    }
  }

  // ── Domínio 3: Recebíveis / Faturas (receivable:*, rec_*, ou UUID em receivables) ──
  const isRecRef = ref.startsWith("receivable:") || ref.startsWith("rec_");
  let recId: string | null = null;
  if (isRecRef) {
    recId = ref.replace(/^receivable:/, "");
  } else if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref)) {
    const { data: recCheck } = await db
      .from("receivables")
      .select("id")
      .eq("id", ref)
      .maybeSingle();
    if (recCheck?.id) recId = recCheck.id;
  }

  if (recId) {
    const { data: receivable } = await db
      .from("receivables")
      .select("id, store_id, debtor_id, creditor_id, total_cents, status")
      .eq("id", recId)
      .maybeSingle();

    if (receivable) {
      if (isPaid) {
        if (receivable.status === "paid") {
          return {
            status: "already_processed",
            domain: "receivables",
            referenceId: receivable.id,
            message: "Recebível já liquidado anteriormente.",
          };
        }
        const expectedCents = Number(receivable.total_cents || 0);
        if (expectedCents > 0 && amountCents < expectedCents) {
          return {
            status: "not_handled",
            domain: "receivables",
            referenceId: receivable.id,
            message: `Valor pago (${amountCents}) inferior ao total do recebível (${expectedCents}).`,
          };
        }

        const { data: settledRow } = await db
          .from("receivables")
          .update({
            status: "paid",
            settled_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", receivable.id)
          .neq("status", "paid")
          .select("id")
          .maybeSingle();

        if (!settledRow) {
          return {
            status: "already_processed",
            domain: "receivables",
            referenceId: receivable.id,
            message: "Recebível já liquidado concorrentemente.",
          };
        }

        if (receivable.debtor_id) {
          await emitFinancialEvent({
            profileId: receivable.debtor_id,
            sourceDomain: "WALLET",
            sourceEntityId: receivable.id,
            eventType: "RECEIVABLE_SETTLED",
            direction: "OUTGOING",
            amountCents,
            description: "Liquidação de fatura/recebível",
            status: "COMPLETED",
          });
        }
      }

      return {
        status: "processed",
        domain: "receivables",
        referenceId: receivable.id,
        message: `Recebível liquidado com sucesso (${status}).`,
      };
    }
  }

  // ── Domínio 4: E-commerce / Pedidos Físicos (RPC nativa de Orders) ──
  const orderId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref) ? ref : null;
  const { data: rpcData, error: rpcError } = await db.rpc("process_marketplace_payment_webhook_atomic", {
    p_provider: provider,
    p_event_id: eventId,
    p_provider_ref: providerRef,
    p_order_id: orderId,
    p_status: status,
    p_amount_cents: amountCents,
    p_payload: payload,
  });

  if (!rpcError && rpcData) {
    if (isPaid && orderId) {
      try {
        const { data: ord } = await db
          .from("orders")
          .select(
            "id, store_id, total_cents, customer_snapshot, fbp, fbc, gclid, gbraid, wbraid, ctwa_clid, client_ip_address, client_user_agent, external_campaign_id, external_ad_id, attribution_snapshot",
          )
          .eq("id", orderId)
          .maybeSingle();

        const resolvedOrd =
          ord ||
          (
            await db
              .from("orders")
              .select("id, store_id, total_cents, customer_snapshot")
              .eq("id", orderId)
              .maybeSingle()
          ).data;

        if (resolvedOrd?.store_id) {
          const custSnap =
            (resolvedOrd as any).customer_snapshot && typeof (resolvedOrd as any).customer_snapshot === "object"
              ? ((resolvedOrd as any).customer_snapshot as Record<string, any>)
              : {};
          const attrSnap =
            (resolvedOrd as any).attribution_snapshot && typeof (resolvedOrd as any).attribution_snapshot === "object"
              ? ((resolvedOrd as any).attribution_snapshot as Record<string, any>)
              : {};

          const nowIso = new Date().toISOString();
          await db
            .from("abandoned_carts_log")
            .update({
              status: "recovered",
              recovered_order_id: resolvedOrd.id,
              updated_at: nowIso,
            })
            .eq("store_id", resolvedOrd.store_id)
            .in("status", ["pending", "contacted"])
            .eq("recovered_order_id", resolvedOrd.id);

          if (custSnap.phone || custSnap.email) {
            let contactCartQuery = db
              .from("abandoned_carts_log")
              .update({
                status: "recovered",
                recovered_order_id: resolvedOrd.id,
                updated_at: nowIso,
              })
              .eq("store_id", resolvedOrd.store_id)
              .in("status", ["pending", "contacted"]);
            if (custSnap.phone) {
              contactCartQuery = contactCartQuery.eq("guest_phone", String(custSnap.phone));
            } else if (custSnap.email) {
              contactCartQuery = contactCartQuery.eq("guest_email", String(custSnap.email).trim().toLowerCase());
            }
            await contactCartQuery.then(() => null, () => null);
          }

          const { dispatchServerSidePixelConversion } = await import("./omnichannel-attribution.server");
          await dispatchServerSidePixelConversion(db, {
            storeId: resolvedOrd.store_id,
            eventName: "Purchase",
            eventId: `purchase_${resolvedOrd.id}`,
            eventSource: "payment_webhook_order",
            actionSource: attrSnap.meta_leadgen_id ? "system_generated" : "website",
            metaLeadgenId: attrSnap.meta_leadgen_id || null,
            externalId: (resolvedOrd as any).customer_id || custSnap.id || null,
            email: custSnap.email || null,
            phone: custSnap.phone || null,
            fullName: custSnap.name || custSnap.full_name || null,
            fbp: (resolvedOrd as any).fbp || attrSnap.fbp || null,
            fbc: (resolvedOrd as any).fbc || attrSnap.fbc || null,
            gclid: (resolvedOrd as any).gclid || attrSnap.gclid || null,
            gbraid: (resolvedOrd as any).gbraid || attrSnap.gbraid || null,
            wbraid: (resolvedOrd as any).wbraid || attrSnap.wbraid || null,
            ctwaClid: (resolvedOrd as any).ctwa_clid || attrSnap.ctwaClid || null,
            clientIpAddress: (resolvedOrd as any).client_ip_address || null,
            clientUserAgent: (resolvedOrd as any).client_user_agent || null,
            campaignId: (resolvedOrd as any).external_campaign_id || attrSnap.campaignId || null,
            adId: (resolvedOrd as any).external_ad_id || attrSnap.adId || null,
            sourceUrl: attrSnap.landingUrl || null,
            customData: {
              order_id: resolvedOrd.id,
              value: Number(resolvedOrd.total_cents || amountCents || 0) / 100,
              currency: "BRL",
            },
          });

          const { stopActiveCadencesForContact } = await import("./marketing-cadence.server");
          await stopActiveCadencesForContact(db, {
            storeId: resolvedOrd.store_id,
            phone: custSnap.phone || null,
            reason: "stopped_by_conversion",
          });
          const { recordGroupMemberPurchaseRevenue } = await import("./whatsapp-group-lifecycle.server");
          await recordGroupMemberPurchaseRevenue(db, {
            storeId: resolvedOrd.store_id,
            customerId: (resolvedOrd as any).customer_id || custSnap.id || null,
            phone: custSnap.phone || null,
            amountCents: Number(resolvedOrd.total_cents || amountCents || 0),
          });
        }
      } catch {
        // Telemetria server-side Purchase nao bloqueia confirmacao de pagamento
      }
    }

    return {
      status: "processed",
      domain: "orders",
      referenceId: orderId,
      message: "Pagamento de pedido de catálogo processado via RPC atômica.",
    };
  }

  // ── Domínio 5: Faturas da Plataforma / Assinaturas & Planos (platform_invoices) ──
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref)) {
    const { data: platformInv } = await db
      .from("platform_invoices")
      .select("id, store_id, amount_cents, status, notes")
      .eq("id", ref)
      .maybeSingle();

    if (platformInv?.id) {
      if (isPaid) {
        if (platformInv.status === "paid") {
          return {
            status: "already_processed",
            domain: "platform_invoices",
            referenceId: platformInv.id,
            message: `Fatura da plataforma ${platformInv.id} já liquidada anteriormente.`,
          };
        }
        const expectedAmount = Number(platformInv.amount_cents || 0);
        if (expectedAmount > 0 && amountCents < expectedAmount) {
          return {
            status: "not_handled",
            domain: "platform_invoices",
            referenceId: platformInv.id,
            message: `Valor recebido (${amountCents}) abaixo do esperado (${expectedAmount}) para fatura ${platformInv.id}.`,
          };
        }
        const nowIso = new Date().toISOString();
        await db
          .from("platform_invoices")
          .update({
            status: "paid",
            paid_at: nowIso,
            notes: platformInv.notes
              ? `${platformInv.notes} | Pago via ${provider} (${providerRef})`
              : `Pago via ${provider} (${providerRef})`,
          })
          .eq("id", platformInv.id);

        if (platformInv.store_id) {
          const { activateStorePlanFromInvoice } = await import("./plan-activation.server");
          await activateStorePlanFromInvoice(db, {
            invoiceId: platformInv.id,
            storeId: platformInv.store_id,
            notes: platformInv.notes,
            actorRole: "payment_webhook",
          });
        }

        return {
          status: "processed",
          domain: "platform_invoices",
          referenceId: platformInv.id,
          message: "Fatura da plataforma liquidada e plano/módulos ativados.",
        };
      }
      if (isFailed) {
        return {
          status: "processed",
          domain: "platform_invoices",
          referenceId: platformInv.id,
          message: `Pagamento não aprovado (${status}) para fatura ${platformInv.id}.`,
        };
      }
    }
  }

  return {
    status: "not_handled",
    domain: "unknown",
    referenceId,
    message: rpcError ? rpcError.message : "Entidade de referência não identificada para este pagamento.",
  };
}
