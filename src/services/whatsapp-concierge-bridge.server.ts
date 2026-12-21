/**
 * whatsapp-concierge-bridge.server.ts — Ponte server-side Waesy-only entre o
 * WhatsApp AI Concierge, o handoff humano (`toolHandoffToHuman`) e o CRM Waesy.
 *
 * REGRAS:
 * - Nunca chama booking nem cria cotação externa no InfoTravel.
 * - Transborda para `human_queue` em pedido explícito de atendente, 2 falhas
 *   consecutivas de entendimento ou intenção de reserva (após registrar rascunho no Waesy).
 */

import {
  buildWhatsAppQuoteCarousel,
  DEFAULT_TRAVEL_CHANNEL_POLICY,
  evaluateConciergeTurn,
  type ConciergeEvaluationResult,
  type ConciergeTravelSlots,
  type WhatsAppCarouselCard,
  type WhatsAppTravelChannelPolicy,
} from "@/lib/travel/whatsapp-travel-concierge";

export interface ConciergeBridgeDeps {
  handoffToHuman: (input: {
    storeId: string;
    threadId: string;
    reason: string;
    targetDepartment: string;
    executiveSummary?: Record<string, unknown>;
  }) => Promise<unknown>;
  createWaesyLeadOrProposalDraft: (input: {
    storeId: string;
    threadId: string;
    phone: string;
    slots: ConciergeTravelSlots;
    note: string;
  }) => Promise<{ draftId: string; proposalToken?: string | null }>;
}

export interface ConciergeBridgeOutput {
  evaluation: ConciergeEvaluationResult;
  replyText: string;
  handoffTriggered: boolean;
  waesyDraftId: string | null;
  carouselCards: WhatsAppCarouselCard[];
  externalInfotravelCallMade: false;
}

export async function processWhatsAppTravelConciergeMessage(
  deps: ConciergeBridgeDeps,
  input: {
    storeId: string;
    threadId: string;
    phone: string;
    message: string;
    previousSlots?: ConciergeTravelSlots | null;
    policy?: WhatsAppTravelChannelPolicy;
    waesyProposalBaseUrl?: string;
    quotedOptions?: Array<{
      title: string;
      subtitle?: string;
      totalCents: number;
      imageUrl?: string | null;
      boardName?: string | null;
    }>;
    referenceYear?: number;
    today?: Date;
  },
): Promise<ConciergeBridgeOutput> {
  const policy = input.policy || DEFAULT_TRAVEL_CHANNEL_POLICY;
  const evaluation = evaluateConciergeTurn({
    message: input.message,
    previousSlots: input.previousSlots,
    policy,
    referenceYear: input.referenceYear,
    today: input.today,
  });

  let handoffTriggered = false;
  let waesyDraftId: string | null = null;
  let proposalToken: string | null = null;

  if (evaluation.nextAction === "collect_passenger_data_for_waesy") {
    const draft = await deps.createWaesyLeadOrProposalDraft({
      storeId: input.storeId,
      threadId: input.threadId,
      phone: input.phone,
      slots: evaluation.slots,
      note: "Solicitação de reserva originada no WhatsApp AI (Waesy-only; sem reserva externa no InfoTravel).",
    });
    waesyDraftId = draft.draftId;
    proposalToken = draft.proposalToken || null;

    if (policy.autoHandoffOnReserveIntent) {
      await deps.handoffToHuman({
        storeId: input.storeId,
        threadId: input.threadId,
        reason: "whatsapp_ai_reserve_request_waesy_only",
        targetDepartment: "turismo_vendas",
        executiveSummary: {
          destination: evaluation.slots.destinationCity,
          departureDate: evaluation.slots.departureDate,
          returnDate: evaluation.slots.returnDate,
          adultsCount: evaluation.slots.adultsCount,
          childrenCount: evaluation.slots.childrenCount,
          serviceMode: evaluation.slots.serviceMode,
          waesyDraftId,
          externalBookingAllowed: false,
          createInfotravelQuoteAllowed: false,
        },
      });
      handoffTriggered = true;
    }
  } else if (evaluation.nextAction === "handoff_to_human") {
    await deps.handoffToHuman({
      storeId: input.storeId,
      threadId: input.threadId,
      reason:
        evaluation.intent === "human_support"
          ? "customer_requested_human"
          : "concierge_repeated_ambiguity",
      targetDepartment: "turismo_atendimento",
      executiveSummary: {
        slots: evaluation.slots,
        ambiguousFlags: evaluation.ambiguousFlags,
      },
    });
    handoffTriggered = true;
  }

  const carouselCards =
    evaluation.nextAction === "ready_to_search" &&
    Array.isArray(input.quotedOptions) &&
    input.quotedOptions.length > 0 &&
    (proposalToken || input.waesyProposalBaseUrl)
      ? buildWhatsAppQuoteCarousel({
          waesyProposalBaseUrl: input.waesyProposalBaseUrl || "https://waesy.com.br",
          proposalToken: proposalToken || input.threadId,
          options: input.quotedOptions,
        })
      : [];

  return {
    evaluation,
    replyText: evaluation.replyPrompt,
    handoffTriggered,
    waesyDraftId,
    carouselCards,
    externalInfotravelCallMade: false,
  };
}
