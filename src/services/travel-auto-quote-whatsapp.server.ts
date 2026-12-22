/**
 * travel-auto-quote-whatsapp.server.ts — Orquestrador Automático de Cotação GDS + Página Web + Carrossel WhatsApp
 *
 * Acionado no evento `lead_created` quando `stores.settings.whatsapp_auto_quote.enabled === true`.
 * Respeita estritamente opt-out, idempotência e credenciais reais de operadora (InfoTravel / Wooba).
 */

import { getWhatsAppNicheCatalog } from "@/lib/niches/niche-ssot";
import { interpolateDynamicTemplateText } from "@/lib/whatsapp-hybrid-templates";
import { canonicalizeWhatsAppPhoneDigits, canonicalizeWhatsAppPhoneE164 } from "@/lib/whatsapp-canonical-phone";

export interface AgencyWhatsAppAutoQuoteSettings {
  enabled: boolean;
  autoQuoteGds: boolean;
  sendCarousel: boolean;
  sendWebProposalLink: boolean;
  templateShortcut: string;
  customMessage: string;
  gdsProviders: Array<"infotravel" | "wooba">;
}

export const DEFAULT_AGENCY_AUTO_QUOTE_SETTINGS: AgencyWhatsAppAutoQuoteSettings = {
  enabled: false,
  autoQuoteGds: true,
  sendCarousel: true,
  sendWebProposalLink: true,
  templateShortcut: "carrossel_pacote_viagem",
  customMessage: "",
  gdsProviders: ["infotravel", "wooba"],
};

export function normalizeAgencyAutoQuoteSettings(raw: unknown): AgencyWhatsAppAutoQuoteSettings {
  const cfg = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const providers = Array.isArray(cfg.gdsProviders)
    ? cfg.gdsProviders.filter((p): p is "infotravel" | "wooba" => p === "infotravel" || p === "wooba")
    : DEFAULT_AGENCY_AUTO_QUOTE_SETTINGS.gdsProviders;
  return {
    enabled: cfg.enabled === true,
    autoQuoteGds: cfg.autoQuoteGds !== false,
    sendCarousel: cfg.sendCarousel !== false,
    sendWebProposalLink: cfg.sendWebProposalLink !== false,
    templateShortcut: String(cfg.templateShortcut || DEFAULT_AGENCY_AUTO_QUOTE_SETTINGS.templateShortcut).trim(),
    customMessage: String(cfg.customMessage || "").trim(),
    gdsProviders: providers.length > 0 ? providers : ["infotravel", "wooba"],
  };
}

function formatCentsBrl(cents: number | null | undefined): string {
  const n = Number(cents || 0);
  if (!Number.isFinite(n) || n <= 0) return "Sob consulta";
  return (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export async function maybeTriggerAutoQuoteWhatsAppOnLeadCreated(
  db: any,
  input: {
    storeId: string;
    leadId: string;
    customerId?: string | null;
    recipientPhone?: string | null;
    recipientName?: string | null;
    destination?: string | null;
    travelStart?: string | null;
    travelEnd?: string | null;
    paxAdults?: number;
    paxChildren?: number;
    estimatedValueCents?: number | null;
    sourceListingId?: string | null;
    sourceListingTitle?: string | null;
    requestRevision?: string | number | null;
    customFields?: Record<string, any>;
  },
): Promise<{ dispatched: boolean; reason?: string; proposalUrl?: string | null }> {
  if (!db || !input.storeId || !input.leadId) {
    return { dispatched: false, reason: "invalid_input" };
  }

  const phoneE164 = input.recipientPhone ? canonicalizeWhatsAppPhoneE164(input.recipientPhone) : null;
  const phoneDigits = input.recipientPhone
    ? canonicalizeWhatsAppPhoneDigits(input.recipientPhone) || input.recipientPhone.replace(/\D/g, "")
    : "";
  if (!phoneE164 && phoneDigits.length < 10) {
    return { dispatched: false, reason: "missing_phone" };
  }

  const { data: storeRow } = await db
    .from("stores")
    .select("id, name, slug, settings")
    .eq("id", input.storeId)
    .maybeSingle();

  const settings = normalizeAgencyAutoQuoteSettings((storeRow?.settings as any)?.whatsapp_auto_quote);
  if (!settings.enabled) {
    return { dispatched: false, reason: "auto_quote_disabled" };
  }

  // Verificar instância WhatsApp conectada
  const { data: instance } = await db
    .from("whatsapp_channel_instances")
    .select("id, provider, status")
    .eq("store_id", input.storeId)
    .in("status", ["connected", "open", "active"])
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!instance?.id) {
    return { dispatched: false, reason: "no_connected_whatsapp_instance" };
  }

  const cf = (input.customFields && typeof input.customFields === "object" ? input.customFields : {}) as Record<string, any>;
  const destination = String(input.destination || cf.destination || "").trim();
  const packageTitle = String(input.sourceListingTitle || cf.source_listing_title || destination || "Roteiro Personalizado").trim();
  const packageImages: string[] = Array.isArray(cf.package_images)
    ? cf.package_images.filter((u: unknown) => typeof u === "string" && u.startsWith("http")).slice(0, 4)
    : [];

  let bestPriceCents = Number(input.estimatedValueCents || 0);
  let quotedSummaryLine = "";
  let gdsOffersCount = 0;

  if (settings.autoQuoteGds && destination && input.travelStart) {
    try {
      const { executeMultiProviderSearch } = await import("@/services/travel-supply-orchestrator.service");
      const gdsRes = await executeMultiProviderSearch({
        agencyId: input.storeId,
        productType: "package",
        destinationIata: destination,
        originIata: String(cf.origin_iata || cf.origin_city || "").trim() || undefined,
        departureDate: input.travelStart,
        returnDate: input.travelEnd || undefined,
        adultsCount: Math.max(1, Number(input.paxAdults || 1)),
        childrenCount: Math.max(0, Number(input.paxChildren || 0)),
        providerCodes: settings.gdsProviders,
      });
      const offers = Array.isArray(gdsRes?.offers) ? gdsRes.offers : [];
      const pricedOffers = offers
        .map((o: any) => ({
          offer: o,
          cents: Number(o?.sellingTotalCents ?? o?.pricing?.selling_total_cents ?? o?.price_cents ?? 0),
        }))
        .filter((entry) => Number.isFinite(entry.cents) && entry.cents > 0)
        .sort((a, b) => a.cents - b.cents);
      if (pricedOffers.length > 0) {
        gdsOffersCount = pricedOffers.length;
        const topOffer = pricedOffers[0].offer as any;
        bestPriceCents = pricedOffers[0].cents;
        quotedSummaryLine = String(topOffer.title || topOffer.hotel?.name || "").trim();
      }
    } catch {
      // Sem credencial ou timeout GDS: segue com catálogo/pacote sem inventar tarifas
    }
  }

  // Gerar página web interativa (/proposta/:token) quando habilitado
  const origin = "https://waesy.com.br";
  const packageUrl = cf.package_url
    ? String(cf.package_url).startsWith("http")
      ? String(cf.package_url)
      : `${origin}${String(cf.package_url)}`
    : input.sourceListingId
      ? `${origin}/classificados/${input.sourceListingId}`
      : `${origin}/loja/${storeRow?.slug || input.storeId}`;

  let proposalUrl = packageUrl;
  if (settings.sendWebProposalLink && (gdsOffersCount > 0 || bestPriceCents > 0 || packageImages.length > 0)) {
    try {
      const token = `prop_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const { data: createdProp } = await (db as any)
        .from("travel_proposals")
        .insert({
          store_id: input.storeId,
          lead_id: input.leadId,
          title: packageTitle,
          destination: destination || packageTitle,
          destination_city: destination || null,
          departure_date: input.travelStart || null,
          return_date: input.travelEnd || null,
          total_price_cents: bestPriceCents > 0 ? bestPriceCents : 0,
          public_token: token,
          client_name: input.recipientName || "Cliente",
          client_whatsapp: phoneE164 || `+${phoneDigits}`,
          status: "draft",
          metadata: {
            auto_generated: true,
            gds_offers_count: gdsOffersCount,
            quoted_option: quotedSummaryLine || null,
            package_images: packageImages,
          },
        })
        .select("id, public_token")
        .single();
      if (createdProp?.public_token) {
        proposalUrl = `${origin}/proposta/${createdProp.public_token}`;
      }
    } catch {
      // Fallback para URL do pacote caso tabela secundária não esteja disponível
    }
  }

  const catalog = getWhatsAppNicheCatalog("tourism", storeRow?.name || "Agência");
  const selectedPreset =
    catalog.templates.find((t) => t.shortcut === settings.templateShortcut) ||
    catalog.templates.find((t) => t.shortcut === (gdsOffersCount > 0 ? "cotacao_automatica_gds" : "inscricao_roteiro_recebida")) ||
    catalog.templates[0];

  const rawTemplate = settings.customMessage || selectedPreset?.body || "Olá {{nome_cliente}}, recebemos sua solicitação para {{pacote}}. Confira em {{link_proposta}}";
  const renderedText = interpolateDynamicTemplateText(
    rawTemplate,
    {
      nome_cliente: input.recipientName || "Cliente",
      loja: String(storeRow?.name || "Agência").trim(),
      pacote: packageTitle,
      destino: destination || packageTitle,
      data_embarque: input.travelStart || "a combinar",
      data_retorno: input.travelEnd || "a combinar",
      valor: formatCentsBrl(bestPriceCents),
      link_pacote: packageUrl,
      link_proposta: proposalUrl,
    },
    undefined,
    false,
  );

  const useCarousel = settings.sendCarousel && packageImages.length > 0;
  const carouselCards = useCarousel
    ? packageImages.map((imgUrl, idx) => ({
        title: idx === 0 ? packageTitle : `${destination || packageTitle} · Foto ${idx + 1}`,
        subtitle:
          idx === 0
            ? `${input.travelStart ? `${input.travelStart}${input.travelEnd ? ` a ${input.travelEnd}` : ""} · ` : ""}${formatCentsBrl(bestPriceCents)}`
            : quotedSummaryLine || "Roteiro selecionado para você",
        imageUrl: imgUrl,
        buttonLabel: "Ver Página",
        buttonUrl: proposalUrl,
      }))
    : [];

  const revisionKey = String(input.requestRevision ?? "r1").trim().replace(/[^a-zA-Z0-9_-]/g, "") || "r1";
  const { error: outboxErr } = await db.from("whatsapp_outbox").upsert(
    {
      store_id: input.storeId,
      channel_instance_id: instance.id,
      provider: instance.provider,
      idempotency_key: `auto_quote:${input.storeId}:${input.leadId}:${revisionKey}`,
      recipient_phone: phoneE164 || `+${phoneDigits}`,
      message_type: useCarousel ? "carousel" : "text",
      payload: useCarousel
        ? {
            cards: carouselCards,
            text: renderedText,
            footer: String(storeRow?.name || "").trim() || undefined,
            link: proposalUrl,
            origin: "auto_quote_lead_created",
            typing_delay_ms: 1500,
          }
        : {
            text: renderedText,
            origin: "auto_quote_lead_created",
            typing_delay_ms: 1500,
          },
      status: "pending",
    },
    { onConflict: "store_id,idempotency_key", ignoreDuplicates: true },
  );

  if (outboxErr) {
    return { dispatched: false, reason: `outbox_error:${outboxErr.message}`, proposalUrl };
  }

  return { dispatched: true, proposalUrl };
}
