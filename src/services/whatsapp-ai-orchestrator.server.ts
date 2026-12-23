/**
 * whatsapp-ai-orchestrator.server.ts — Orquestrador Unificado de IA para Waesy Talk
 *
 * Conecta:
 * 1. Core Multinicho + Presets Turis (`src/lib/ai/niche-agent-engine.ts`)
 * 2. Contexto CRM 360 + Kanban (proposta enviada vs pendente + alerta interno)
 * 3. Contexto de Atribuição de Anúncio (Meta Ads / CTWA headline, campanha, anúncio)
 * 4. Sondagem Consultiva (4 As no Turismo) persistida em `leads_crm.sondagem_checklist`
 * 5. Execução real de Tools (Catálogo/Pacotes Turis, Políticas ANAC, Pedidos, PIX, Transbordo Humano)
 * 6. Síntese de Voz (TTS) opcional via Storage (`chat-media-private` signed URL)
 */

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  evaluateSondagemChecklist,
  resolveSkillForInboundContext,
  sanitizeAiSmellFromWhatsAppReply,
  type CoreAgentSkill,
  type SondagemChecklistResult,
} from "@/lib/ai/niche-agent-engine";
import { buildMultiNicheCopilotContextAndReply, type MultiNicheCopilotInsight } from "@/services/omnichannel-ai-copilot.server";
import {
  toolCheckInventory,
  toolGetOrderStatus,
  toolGetTourismAviationPolicies,
  toolHandoffToHuman,
  toolLookupTourismPackages,
  toolSearchLiveGdsTravelQuote,
  toolCreateProposalDraftWeb,
  applyPromptInjectionFirewall,
  applyOutputDlpFirewall,
  type PackageItemResult,
} from "@/services/whatsapp-ai-agent-tools.server";
import {
  toolGetTravelerDossierAndCredits,
  toolHandleAnacFlightDisruption,
} from "@/services/whatsapp-corporate-travel-tools.server";
import { resolveUnifiedNicheId } from "@/lib/niches/niche-ssot";
import { buildUnifiedDomainIntelligence } from "@/lib/compliance/domain-intelligence-engine";
import {
  buildExecutiveHandoffSummary,
  loadAndCompactThreeLayerMemory,
  upsertSelectiveStoreRagChunk,
  type LeadStructuredDossier,
} from "@/services/whatsapp-memory-layers.server";
import { resolveDestinationTravelRequirements } from "@/services/travel-advisor-enrichment.server";
import { renderAndUploadProposalVisualCard } from "@/services/proposal-card-renderer.server";
import {
  detectProposalSentInMessages,
  shouldAdvanceStageOnProposalSent,
} from "@/lib/ai/proposal-detection";

export interface MultimodalInboundAttachment {
  kind: "image" | "audio" | "pdf" | "document";
  url?: string | null;
  transcript?: string | null;
  ocrText?: string | null;
  caption?: string | null;
  fileName?: string | null;
}

export function buildMultimodalContextBlock(
  attachments?: MultimodalInboundAttachment[] | null,
): { mergedText: string; summaryLines: string[] } {
  if (!Array.isArray(attachments) || attachments.length === 0) {
    return { mergedText: "", summaryLines: [] };
  }
  const summaryLines: string[] = [];
  const extractedFragments: string[] = [];

  for (const att of attachments.slice(0, 5)) {
    const label =
      att.kind === "audio"
        ? "Áudio transcrito"
        : att.kind === "image"
          ? "Imagem/Print analisado"
          : att.kind === "pdf"
            ? "PDF extraído"
            : "Documento anexado";
    const textBody = [att.transcript, att.ocrText, att.caption]
      .map((v) => String(v || "").trim())
      .filter(Boolean)
      .join(" | ");
    if (textBody) {
      summaryLines.push(`[${label}${att.fileName ? ` (${att.fileName})` : ""}]: ${textBody.slice(0, 600)}`);
      extractedFragments.push(textBody.slice(0, 600));
    } else if (att.url) {
      summaryLines.push(`[${label} recebido]: ${att.fileName || att.url}`);
    }
  }

  return {
    mergedText: extractedFragments.join("\n"),
    summaryLines,
  };
}

export interface OrchestratedWhatsAppAiResult {
  replyText: string;
  replyChunks?: string[];
  skillUsed: CoreAgentSkill;
  sondagem: SondagemChecklistResult;
  copilotInsight: MultiNicheCopilotInsight;
  toolsExecuted: string[];
  handoffTriggered: boolean;
  crmProposalStatus: "sent" | "draft" | "none";
  missingProposalAlertTriggered: boolean;
  adAttributionContext: string | null;
  dossier?: LeadStructuredDossier;
  generatedProposal?: {
    proposalUrl: string;
    publicToken: string;
    cardImageUrl?: string | null;
    cardFormat?: "png" | "svg";
  } | null;
}

export function splitWhatsAppReplyNaturally(text: string): string[] {
  const clean = String(text || "").trim();
  if (!clean) return [];
  if (clean.length <= 280) return [clean];

  const paragraphs = clean
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length > 1 && paragraphs.length <= 4) {
    return paragraphs;
  }

  const sentences = clean.match(/[^.!?]+[.!?]+(?:\s+|$)/g) || [clean];
  const chunks: string[] = [];
  let buffer = "";
  for (const s of sentences) {
    if ((buffer + s).trim().length > 260 && buffer.trim().length > 0) {
      chunks.push(buffer.trim());
      buffer = s;
    } else {
      buffer += s;
    }
  }
  if (buffer.trim()) chunks.push(buffer.trim());
  return chunks.slice(0, 4);
}

export async function orchestrateWhatsAppAiReply(params: {
  db: SupabaseClient;
  storeId: string;
  threadId: string;
  phone: string;
  customerName?: string | null;
  latestMessageText: string;
  multimodalAttachments?: MultimodalInboundAttachment[] | null;
  effectiveAgentSlug?: string | null;
  enabledSkillSlugs?: string[] | null;
  intent: string;
  threadMeta: Record<string, any>;
  threadAttribution?: Record<string, any> | null;
}): Promise<OrchestratedWhatsAppAiResult> {
  const { db, storeId, threadId, phone, effectiveAgentSlug, intent, threadMeta, threadAttribution } = params;
  const multimodal = buildMultimodalContextBlock(params.multimodalAttachments);
  const latestMessageText = multimodal.mergedText
    ? `${params.latestMessageText}\n${multimodal.mergedText}`.trim()
    : params.latestMessageText;
  const phoneDigits = String(phone || "").replace(/\D/g, "");
  const suffix8 = phoneDigits.length >= 8 ? phoneDigits.slice(-8) : "";

  // 0. Firewall Anti-Prompt-Injection & Defesa Ativa (Camada 1 & 4)
  const firewall = applyPromptInjectionFirewall(latestMessageText);
  if (!firewall.isSafe) {
    await db.from("integration_connector_events").insert({
      store_id: storeId,
      provider: "security_firewall",
      action: "prompt_injection_blocked",
      outcome: "error",
      error_code: "JAILBREAK_ATTEMPT_FLAGGED",
      duration_ms: 1,
    }).then(() => null, () => null);

    return {
      replyText: "Compreendi seu contato. Para sua segurança e privacidade, nossa equipe de consultores especializados assumirá a conversa para te auxiliar diretamente.",
      skillUsed: {
        slug: "security_guardian",
        name: "Guardião de Segurança",
        niche: "general",
        category: "triage",
        objective: "Proteger o canal contra tentativas de prompt injection e encaminhar ao consultor humano.",
        systemPrompt: "",
        openingQuestions: [],
        guardrails: [],
        recommendedTools: [],
      },
      sondagem: {
        nicheId: "general",
        pillars: [],
        completedCount: 0,
        totalCount: 0,
        completionPct: 100,
        nextMissingPillar: null,
      },
      copilotInsight: {
        buyerIntent: "cold",
        sdrScore: 0,
        nicheId: "general",
        detectedObjections: ["Tentativa de injeção ou extração de instrução bloqueada."],
        recommendedNextStep: "Intervenção humana de segurança",
        suggestedReply: "Compreendi seu contato. Para sua segurança e privacidade, nossa equipe de consultores especializados assumirá a conversa para te auxiliar diretamente.",
        catalogMatchTitle: null,
        aiProviderUsed: "security_firewall",
        usedAi: false,
        generatedAt: new Date().toISOString(),
      },
      toolsExecuted: ["prompt_injection_firewall"],
      handoffTriggered: true,
      crmProposalStatus: "none",
      missingProposalAlertTriggered: false,
      adAttributionContext: null,
    };
  }

  // 1. Resolve nicho da loja, vínculo estrito (store_id, thread_id) -> lead_id/customer_id e unidades ativas
  const [storeRes, threadRes, storeUnitsRes] = await Promise.all([
    db.from("stores").select("name, primary_niche_id, slug, ai_knowledge_base, settings").eq("id", storeId).maybeSingle(),
    db.from("chat_threads").select("id, lead_id, customer_id").eq("id", threadId).eq("store_id", storeId).maybeSingle(),
    db
      .from("store_locations")
      .select("id, label, city, state, address, operational_status, whatsapp_phone")
      .eq("store_id", storeId)
      .eq("is_active", true)
      .order("is_primary", { ascending: false })
      .limit(12)
      .then((r) => r, () => ({ data: [] as any[] })),
  ]);
  const activeStoreUnits = Array.isArray(storeUnitsRes?.data) ? storeUnitsRes.data : [];

  const threadLeadId = (threadRes.data as any)?.lead_id || null;
  const threadCustomerId = (threadRes.data as any)?.customer_id || null;
  let leadsQuery = db
    .from("leads_crm")
    .select("id, full_name, status, pipeline_stage, destination, travel_start, travel_end, pax_adults, pax_children, children_ages, estimated_value_cents, source, sondagem_checklist, structured_dossier, rolling_summary, custom_fields, room_occupancies, customer_id, created_at")
    .eq("store_id", storeId);

  if (threadLeadId) {
    leadsQuery = leadsQuery.eq("id", threadLeadId);
  } else if (threadCustomerId) {
    leadsQuery = leadsQuery.eq("customer_id", threadCustomerId);
  } else if (phoneDigits.length >= 10) {
    leadsQuery = leadsQuery.ilike("phone", `%${phoneDigits.slice(-10)}%`);
  } else if (suffix8) {
    leadsQuery = leadsQuery.ilike("phone", `%${suffix8}%`);
  }

  const leadsRes =
    threadLeadId || threadCustomerId || suffix8
      ? await leadsQuery.order("updated_at", { ascending: false }).limit(1)
      : { data: [] as any[] };

  const store = storeRes.data as any;
  const storeSettings = (store?.settings && typeof store.settings === "object" ? store.settings : {}) as Record<string, any>;
  const nicheId = resolveUnifiedNicheId(
    store?.primary_niche_id || storeSettings.niche || storeSettings.segment || "generic",
  );
  const isTourism = nicheId === "tourism";
  const primaryLead = (leadsRes.data || [])[0] || null;

  // 1.1 Memória em 3 Camadas (Ficha Estruturada Viva + Rolling Summary + Janela Curta 8 msgs + RAG Seletivo)
  const memoryLayers = await loadAndCompactThreeLayerMemory({
    db,
    storeId,
    threadId,
    leadId: primaryLead?.id || null,
    customerId: primaryLead?.customer_id || null,
    nicheId,
    latestMessageText,
    existingDossier: primaryLead?.structured_dossier || null,
    existingRollingSummary: primaryLead?.rolling_summary || null,
  });
  const { dossier, rollingSummary, recentWindow, ragSnippets } = memoryLayers;

  // Verifica se já existe proposta/orçamento enviado no CRM/Kanban OU detectado ao vivo no histórico do WhatsApp
  let crmProposalStatus: "sent" | "draft" | "none" = "none";
  let liveProposalDetectedAt: string | null = null;
  let liveProposalSignal: string | null = null;
  if (isTourism && primaryLead?.id) {
    const { data: proposals } = await db
      .from("travel_proposals")
      .select("id, status, title, destination_city, public_token")
      .eq("store_id", storeId)
      .eq("lead_id", primaryLead.id)
      .order("updated_at", { ascending: false })
      .limit(3);
    if (proposals && proposals.length > 0) {
      crmProposalStatus = proposals.some((p: any) => p.status === "sent" || p.status === "approved")
        ? "sent"
        : "draft";
    }
  }
  if (crmProposalStatus === "none" && (primaryLead?.id || threadCustomerId)) {
    try {
      let qBuilder = db
        .from("quotes")
        .select("id, status, quote_number, total_cents")
        .eq("store_id", storeId);
      qBuilder = primaryLead?.id
        ? qBuilder.eq("lead_id", primaryLead.id)
        : qBuilder.eq("customer_id", threadCustomerId);
      const { data: stdQuotes } = await qBuilder.order("created_at", { ascending: false }).limit(3);
      if (stdQuotes && stdQuotes.length > 0) {
        crmProposalStatus = stdQuotes.some((q: any) => ["sent", "approved", "accepted"].includes(String(q.status || "")))
          ? "sent"
          : "draft";
      }
    } catch {
      // ignora caso tabela quotes não esteja populada no mock
    }
  }
  const liveProposalEvidence = detectProposalSentInMessages({
    messages: recentWindow,
    leadCustomFields:
      primaryLead?.custom_fields && typeof primaryLead.custom_fields === "object"
        ? (primaryLead.custom_fields as Record<string, any>)
        : null,
  });
  if (liveProposalEvidence.detected && crmProposalStatus !== "sent") {
    crmProposalStatus = "sent";
    liveProposalDetectedAt = liveProposalEvidence.sentAt || new Date().toISOString();
    liveProposalSignal = liveProposalEvidence.signal;
  }

  // Lê governança da etapa atual do lead no Kanban para contextualizar a IA ao vivo
  let activeStageContext: string | null = null;
  if (primaryLead) {
    try {
      const leadStageKey = String((primaryLead as any).pipeline_stage || primaryLead.status || "").trim();
      if (leadStageKey) {
        const { data: stageCfg } = await db
          .from("kanban_stage_configs")
          .select("title, purpose, phase_rules")
          .eq("store_id", storeId)
          .in("module", ["commercial_crm", "turismo", "crm"])
          .eq("stage_key", leadStageKey)
          .maybeSingle();
        if (stageCfg) {
          const rules = ((stageCfg as any).phase_rules || {}) as Record<string, any>;
          const flags = [
            rules.is_review_stage ? "etapa de revisão/aprovação" : null,
            rules.lock_editing_to_assignees ? "edição restrita aos responsáveis" : null,
          ].filter(Boolean);
          activeStageContext = `Etapa Kanban Atual: ${(stageCfg as any).title || leadStageKey} (${(stageCfg as any).purpose || "fluxo"})${flags.length ? ` [${flags.join(", ")}]` : ""}`;
        }
      }
    } catch {
      // ignora em ambientes enxutos
    }
  }

  // Verifica se o cliente já é pós-venda (viagem confirmada / pedido ganho)
  const isPostSaleCustomer =
    primaryLead?.status === "won" ||
    primaryLead?.pipeline_stage === "won" ||
    Boolean(threadMeta?.is_post_sale_customer);

  // 2. Avalia Sondagem 4 As (ou equivalente do nicho) sobre histórico real + janela recente + quartos já informados no App
  const leadRooms = isTourism
    ? (Array.isArray((primaryLead as any)?.room_occupancies) && (primaryLead as any).room_occupancies.length > 0 && (primaryLead as any).room_occupancies) ||
      (Array.isArray((primaryLead as any)?.custom_fields?.rooms_distribution) &&
        (primaryLead as any).custom_fields.rooms_distribution.length > 0 &&
        (primaryLead as any).custom_fields.rooms_distribution) ||
      (Array.isArray((primaryLead as any)?.custom_fields?.room_occupancies) &&
        (primaryLead as any).custom_fields.room_occupancies.length > 0 &&
        (primaryLead as any).custom_fields.room_occupancies) ||
      []
    : [];
  const leadRoomsAdults =
    leadRooms.length > 0
      ? leadRooms.reduce((sum: number, r: any) => sum + Math.max(1, Number(r?.adults ?? r?.adultsCount ?? 1)), 0)
      : Number((primaryLead as any)?.pax_adults || 0);
  const leadRoomsChildAges: number[] =
    leadRooms.length > 0
      ? leadRooms.flatMap((r: any) => (Array.isArray(r?.childrenAges) ? r.childrenAges.map(Number) : []))
      : Array.isArray((primaryLead as any)?.children_ages)
        ? (primaryLead as any).children_ages.map(Number)
        : [];
  const leadTotalPax = leadRoomsAdults + leadRoomsChildAges.length;
  const roomsContextSummary =
    isTourism && leadRooms.length > 0
      ? `Distribuição de quartos já informada pelo cliente no App Oficial (NÃO perguntar novamente): ${leadRooms
          .map((r: any, i: number) => {
            const ad = Math.max(1, Number(r.adults ?? r.adultsCount ?? 1));
            const ages = Array.isArray(r.childrenAges) ? r.childrenAges : [];
            return `Quarto ${i + 1}: ${ad} adulto(s)${ages.length ? `, ${ages.length} criança(s) (${ages.join(", ")} anos)` : ""}`;
          })
          .join(" | ")}${leadTotalPax >= 10 ? " [Modo Grupo / Excursão]" : ""}`
      : "";

  const customerTranscript = [
    roomsContextSummary,
    rollingSummary ? `Resumo anterior: ${rollingSummary}` : "",
    ...recentWindow
      .filter((m) => !m.is_staff_reply)
      .map((m) => {
        const payload = ((m as any).payload && typeof (m as any).payload === "object" ? (m as any).payload : {}) as Record<string, any>;
        return [
          typeof m.message === "string" ? m.message : "",
          typeof payload.transcript === "string" && payload.transcript.trim()
            ? `[Transcrição de áudio]: ${payload.transcript.trim()}`
            : "",
          typeof payload.vision_summary === "string" && payload.vision_summary.trim()
            ? `[Resumo de imagem/documento]: ${payload.vision_summary.trim()}`
            : "",
        ]
          .filter(Boolean)
          .join(" ");
      }),
    latestMessageText,
  ]
    .filter(Boolean)
    .join("\n");

  const sondagem = evaluateSondagemChecklist({
    nicheId,
    transcriptText: customerTranscript,
    existingChecklist: (primaryLead?.sondagem_checklist as any) || (threadMeta?.sondagem_checklist as any) || null,
  });

  // Persiste progresso da Sondagem em leads_crm para o operador visualizar no Customer 360 / Kanban
  if (primaryLead?.id) {
    const checklistMap: Record<string, { completed: boolean; snippet: string | null }> = {};
    for (const p of sondagem.pillars) {
      checklistMap[p.key] = { completed: p.completed, snippet: p.extractedSnippet };
    }
    await db
      .from("leads_crm")
      .update({ sondagem_checklist: checklistMap, updated_at: new Date().toISOString() })
      .eq("id", primaryLead.id)
      .eq("store_id", storeId)
      .then(() => null, () => null);
  }

  // 3. Resolve Skill Canônica (Core + Presets por Vertical, respeitando enabledSkillSlugs)
  const skillUsed = resolveSkillForInboundContext({
    nicheId,
    agentSlug: effectiveAgentSlug,
    enabledSkillSlugs: params.enabledSkillSlugs,
    intent,
    hasSentProposal: crmProposalStatus === "sent",
    isPostSaleCustomer,
  });

  // 4. Monta contexto de Anúncio / Campanha (CTWA / Meta Ads / UTM)
  const attr = (threadAttribution && typeof threadAttribution === "object" ? threadAttribution : {}) as Record<string, any>;
  const adParts = [
    attr.ad_headline ? `Título do anúncio: "${attr.ad_headline}"` : null,
    attr.ad_name ? `Anúncio: ${attr.ad_name}` : null,
    attr.campaign_name || attr.utm_campaign ? `Campanha: ${attr.campaign_name || attr.utm_campaign}` : null,
    attr.source_platform || attr.utm_source ? `Origem: ${attr.source_platform || attr.utm_source}` : null,
  ].filter(Boolean);
  const adAttributionContext = adParts.length > 0 ? adParts.join(" | ") : null;

  // 5. Execução real de Tools baseada em intenção e nicho
  const toolsExecuted: string[] = [];
  const toolSnippets: string[] = [];
  let handoffTriggered = false;
  let generatedProposal: {
    proposalUrl: string;
    publicToken: string;
    cardImageUrl?: string | null;
    cardFormat?: "png" | "svg";
  } | null = null;
  const quotesConsulted: string[] = [];

  if (multimodal.summaryLines.length > 0) {
    toolsExecuted.push("process_multimodal_attachments");
    toolSnippets.push(`Contexto Multimodal recebido do cliente:\n${multimodal.summaryLines.join("\n")}`);
  }

  const normalizedMsg = latestMessageText.toLowerCase();
  if (isTourism && (intent === "quote_request" || /(cotar|cota[cç][aã]o|pacote|excurs|grupo|roteiro|viagem|voo|hotel|passagem|pre[cç]o|valor|destino)/i.test(normalizedMsg))) {
    try {
      const pkgRes = await toolLookupTourismPackages({
        storeId,
        query: latestMessageText.slice(0, 120),
        limit: 3,
      });
      toolsExecuted.push("lookup_tourism_packages");
      const packagesList: PackageItemResult[] = Array.isArray(pkgRes)
        ? pkgRes
        : Array.isArray((pkgRes as any)?.packages)
          ? (pkgRes as any).packages
          : [];
      if (packagesList.length > 0) {
        const lines = packagesList.map(
          (p: PackageItemResult) => `- ${p.title} (${p.destination || "Roteiro"}): ${p.priceDisplay}${p.installmentTerms ? ` | ${p.installmentTerms}` : ""}`,
        );
        toolSnippets.push(`Pacotes/Grupos ativos encontrados no catálogo:\n${lines.join("\n")}`);
      }
    } catch {
      // fallback silencioso
    }

    // Pesquisador de Destino, Clima, Visto & Vacina (Squad Especialista)
    const resolvedDestination =
      dossier.demanda.destinos[0] ||
      (primaryLead as any)?.destination ||
      sondagem.pillars?.find((p: any) => p.key === "ambiente" || p.key === "aonde" || p.key === "destination")?.extractedSnippet ||
      "";

    if (resolvedDestination) {
      try {
        const advisorReq = await resolveDestinationTravelRequirements({
          destination: resolvedDestination,
          departureDate: dossier.demanda.data_ida || (primaryLead as any)?.travel_start || null,
          returnDate: dossier.demanda.data_volta || (primaryLead as any)?.travel_end || null,
          paxCount:
            (dossier.demanda.adultos || (primaryLead as any)?.pax_adults || 1) +
            (dossier.demanda.criancas_idades?.length || (primaryLead as any)?.pax_children || 0),
          hasMinor:
            (dossier.demanda.criancas_idades?.length || 0) > 0 ||
            Number((primaryLead as any)?.pax_children || 0) > 0,
        });
        toolsExecuted.push("resolve_destination_travel_requirements");
        toolSnippets.push(`Inteligência de Destino (Clima, Visto & Vacina):\n${advisorReq.formattedBrief}`);
        await upsertSelectiveStoreRagChunk(db, {
          storeId,
          leadId: primaryLead?.id || null,
          threadId,
          memoryDomain: "destination",
          content: advisorReq.formattedBrief,
          metadata: { destination: resolvedDestination },
        });
      } catch (err: any) {
        console.warn("[whatsapp-ai-orchestrator] Falha no pesquisador de destino:", err?.message || err);
      }
    }

    // Cotação GDS em Tempo Real (InfoTravel & Wooba) usando parâmetros reais da Ficha Estruturada e App Oficial (zero hardcodes)
    if (resolvedDestination) {
      try {
        const hasSomenteAereo = dossier.comandos_detectados.includes("somente_aereo");
        const realAdults = dossier.demanda.adultos || leadRoomsAdults || 1;
        const realChildrenAges =
          dossier.demanda.criancas_idades.length > 0 ? dossier.demanda.criancas_idades : leadRoomsChildAges;
        const normalizedGdsRooms =
          leadRooms.length > 0
            ? leadRooms.map((r: any) => ({
                adults: Math.max(1, Number(r?.adults ?? r?.adultsCount ?? 1)),
                childrenAges: Array.isArray(r?.childrenAges) ? r.childrenAges.map(Number) : [],
              }))
            : undefined;
        const liveGds = await toolSearchLiveGdsTravelQuote({
          storeId,
          phone: phoneDigits || "anon",
          destination: resolvedDestination,
          origin: dossier.demanda.origem || (primaryLead as any)?.custom_fields?.origin_city || undefined,
          departureDate: dossier.demanda.data_ida || (primaryLead as any)?.travel_start || undefined,
          returnDate: dossier.demanda.data_volta || (primaryLead as any)?.travel_end || undefined,
          category: hasSomenteAereo || normalizedMsg.includes("voo") || normalizedMsg.includes("passagem")
            ? "flights"
            : normalizedMsg.includes("hotel")
              ? "hotels"
              : "packages",
          adults: realAdults,
          childrenAges: realChildrenAges,
          rooms: normalizedGdsRooms,
          leadId: primaryLead?.id || null,
        });
        toolsExecuted.push("search_live_gds_travel_quote");
        if (liveGds.options.length > 0) {
          const gdsLines = liveGds.options.map(
            (o) => `- [${o.badge}] ${o.title} (${o.destination}): ${o.priceDisplay}${o.includes.length ? ` (Inclui: ${o.includes.slice(0, 3).join(", ")})` : ""}`,
          );
          quotesConsulted.push(...gdsLines);
          toolSnippets.push(`Cotações reais consultadas (${realAdults} adulto(s)):\n${gdsLines.join("\n")}\nAviso: ${liveGds.providerNotice}`);

          if (
            /(gerar proposta|enviar proposta|link da proposta|mandar proposta|formalizar proposta)/i.test(normalizedMsg) ||
            dossier.comandos_detectados.includes("enviar_pdf_ou_imagem") ||
            (sondagem.completionPct >= 75 && crmProposalStatus === "none")
          ) {
            const topOption = liveGds.options[0];
            const draftWeb = await toolCreateProposalDraftWeb({
              storeId,
              customerName: params.customerName || primaryLead?.full_name || "Viajante",
              customerPhone: phoneDigits,
              destination: topOption.destination,
              totalPriceCents: topOption.priceCents,
              packageTitle: topOption.title,
              notes: `Cotação real (${topOption.badge}) — ${realAdults} adulto(s).`,
            });
            if (draftWeb.success) {
              toolsExecuted.push("create_proposal_draft_web");
              crmProposalStatus = "sent";
              const visualCard = await renderAndUploadProposalVisualCard({
                db,
                storeId,
                input: {
                  storeName: store?.name || "Agência",
                  title: topOption.title,
                  destination: topOption.destination,
                  customerName: params.customerName || primaryLead?.full_name || "Viajante",
                  totalPriceCents: topOption.priceCents,
                  installmentLabel: dossier.orcamento.forma_pagamento
                    ? `Condição preferida: ${dossier.orcamento.forma_pagamento}`
                    : "Parcelamento ou Pix com desconto à vista",
                  highlights: topOption.includes?.slice(0, 4) || [],
                  proposalUrl: draftWeb.proposalUrl,
                  publicToken: draftWeb.publicToken,
                },
              }).catch(() => null);
              if (visualCard?.mediaUrl) {
                toolsExecuted.push("render_proposal_visual_card");
              }
              generatedProposal = {
                proposalUrl: draftWeb.proposalUrl,
                publicToken: draftWeb.publicToken,
                cardImageUrl: visualCard?.mediaUrl || null,
                cardFormat: visualCard?.format,
              };
              toolSnippets.push(
                `Proposta interativa gerada automaticamente! Link: ${draftWeb.proposalUrl}${visualCard?.mediaUrl ? ` | Card Visual (${visualCard.format.toUpperCase()}): pronto para envio no WhatsApp.` : ""}`,
              );
            }
          }
        } else if (liveGds.credentialBlocked) {
          toolSnippets.push(
            `AVISO OPERACIONAL CRÍTICO: A agência não possui credencial GDS/operadora ativa para cotação automática agora. NÃO invente tarifas nem disponibilidade. Informe ao cliente com transparência que a solicitação estruturada (${resolvedDestination}, ${realAdults} adulto(s)) foi registrada para o consultor enviar a cotação oficial.`,
          );
        }
      } catch (err: any) {
        console.warn("[whatsapp-ai-orchestrator] Falha na cotação GDS:", err?.message || err);
      }
    }
  }

  if (isTourism && /(bagagem|anac|cancelamento|reembolso|remarca|check-?in|passaporte|menor|autoriza[cç][aã]o|atraso)/i.test(normalizedMsg)) {
    try {
      const policy = toolGetTourismAviationPolicies();
      toolsExecuted.push("get_tourism_aviation_policies");
      const matched = policy.policies.find((p) =>
        normalizedMsg.includes("bagagem")
          ? p.topic.toLowerCase().includes("bagagem")
          : normalizedMsg.includes("cancel") || normalizedMsg.includes("reembols")
            ? p.topic.toLowerCase().includes("cancelamento")
            : normalizedMsg.includes("atraso")
              ? p.topic.toLowerCase().includes("atraso")
              : p.topic.toLowerCase().includes("parcelamento"),
      ) || policy.policies[0];
      if (matched) {
        toolSnippets.push(`Política oficial ANAC (${matched.topic}): ${matched.rules[0]} ${matched.importantNotice}`);
      }
    } catch (err: any) {
      console.warn("[whatsapp-ai-orchestrator] ANAC policy lookup failed:", err?.message || err);
    }
  }

  // 5.1 Ferramentas de Turismo Corporativo (Dossiê/Créditos Aéreos & Disrupção ANAC 400)
  const isCorporateTourism =
    isTourism &&
    (storeSettings.tourism_mode === "corporate" ||
      storeSettings.commercial_operating_model === "turismo_corporativo" ||
      /(corporativ|cr[eé]dito\s+a[eé]reo|bilhete\s+n[aã]o\s+voado|pnr|reacomoda)/i.test(normalizedMsg));

  if (isCorporateTourism && phoneDigits.length >= 10) {
    try {
      const corpDossier = await toolGetTravelerDossierAndCredits({
        agencyId: storeId,
        travelerPhone: phoneDigits,
      });
      toolsExecuted.push("get_traveler_dossier_and_credits");
      toolSnippets.push(
        `Dossiê Corporativo do Viajante: ${corpDossier.tripsSummary} | ${corpDossier.creditsSummary}`,
      );
    } catch (err: any) {
      console.warn("[whatsapp-ai-orchestrator] toolGetTravelerDossierAndCredits failed:", err?.message || err);
    }
  }

  if (isTourism && /(voo atrasado|voo cancelado|atraso de \d+\s*h|overbooking)/i.test(normalizedMsg)) {
    try {
      const delayMatch = normalizedMsg.match(/(\d{1,2})\s*h(?:oras?)?/i);
      const flightMatch = latestMessageText.match(/\b([A-Z]{2}\s?\d{3,4})\b/);
      const pnrMatch = latestMessageText.match(/\bPNR[:\s]+([A-Z0-9]{5,8})\b/i);
      const disruption = await toolHandleAnacFlightDisruption({
        agencyId: storeId,
        pnr: pnrMatch?.[1]?.toUpperCase() || "EM_APURACAO",
        flightNumber: flightMatch?.[1]?.replace(/\s+/g, "") || "VOO_REPORTADO",
        reason: /cancelad/i.test(normalizedMsg) ? ("airline_cancellation" as any) : ("airline_delay" as any),
        delayHours: delayMatch?.[1] ? Math.max(1, Number(delayMatch[1])) : 4,
        passengerPhone: phoneDigits,
      });
      toolsExecuted.push("handle_anac_flight_disruption");
      toolSnippets.push(`Assistência ANAC 400:\n${disruption.rightsSummary}`);
    } catch (err: any) {
      console.warn("[whatsapp-ai-orchestrator] toolHandleAnacFlightDisruption failed:", err?.message || err);
    }
  }

  // 5.2 Ferramentas Multi-Nicho para os outros 20 verticais SSOT (Estoque, Agenda/Serviços, Imóveis/Veículos e Orçamentos)
  const inventoryNiches = [
    "retail",
    "pharmacy",
    "market_perishables",
    "gastronomy",
    "automotive",
    "vet_petshop",
    "events",
    "education",
    "generic",
  ];
  if (
    !isTourism &&
    inventoryNiches.includes(nicheId) &&
    (intent === "quote_request" ||
      /(tem|estoque|dispon[ií]vel|pre[cç]o|valor|quanto|card[aá]pio|menu|produto|pe[cç]a|medicamento|rem[eé]dio|ingresso|curso|comprar|pedir)/i.test(
        normalizedMsg,
      ))
  ) {
    try {
      const stopWords = new Set([
        "quero",
        "pedir",
        "comprar",
        "preciso",
        "procuro",
        "para",
        "entrega",
        "retirada",
        "hoje",
        "amanha",
        "amanhã",
        "quanto",
        "fica",
        "valor",
        "preco",
        "preço",
        "grande",
        "grandes",
        "media",
        "pequena",
        "unidades",
      ]);
      const candidateTokens = (dossier.demanda_principal || latestMessageText)
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !/^\d+$/.test(w) && !stopWords.has(w))
        .map((w) => w.replace(/s$/, ""));

      let stockItems = await toolCheckInventory({
        storeId,
        query: candidateTokens[0] || "",
        limit: 5,
      });
      if (stockItems.length === 0 && candidateTokens.length > 1) {
        stockItems = await toolCheckInventory({
          storeId,
          query: candidateTokens[1],
          limit: 5,
        });
      }
      if (stockItems.length === 0) {
        stockItems = await toolCheckInventory({
          storeId,
          query: "",
          limit: 5,
        });
      }
      toolsExecuted.push("check_inventory");
      if (stockItems.length > 0) {
        const lines = stockItems.map(
          (it) => `- ${it.title}: ${it.priceDisplay} (${it.inStock ? "Disponível" : "Sob consulta"})`,
        );
        toolSnippets.push(`Itens encontrados em estoque/catálogo:\n${lines.join("\n")}`);
      }
    } catch {
      // fallback silencioso
    }
  }

  const bookingServiceNiches = [
    "healthcare",
    "dental",
    "aesthetics_clinic",
    "psychology",
    "beauty_salon",
    "barbershop",
    "vet_petshop",
    "services",
    "law_firm",
    "accounting",
  ];
  if (
    bookingServiceNiches.includes(nicheId) &&
    (intent === "quote_request" ||
      /(agendar|agenda|hor[aá]rio|consulta|procedimento|atendimento|vaga|marcar|valor|pre[cç]o|servi[cç]o|reuni[aã]o|avali[aã][cç][aã]o)/i.test(
        normalizedMsg,
      ))
  ) {
    try {
      const [servicesRes, busyApptsRes] = await Promise.all([
        Promise.resolve(
          db
            .from("booking_services")
            .select("id, name, title, duration_minutes, price_cents, is_active")
            .eq("store_id", storeId)
            .limit(8),
        ).catch(() => ({ data: [] as any[] })),
        Promise.resolve(
          db
            .from("appointments")
            .select("starts_at, ends_at, status")
            .eq("store_id", storeId)
            .neq("status", "cancelled")
            .order("starts_at", { ascending: true })
            .limit(8),
        ).catch(() => ({ data: [] as any[] })),
      ]);
      toolsExecuted.push("lookup_booking_services");
      const activeServices = ((servicesRes as any)?.data || []).filter((s: any) => s.is_active !== false);
      if (activeServices.length > 0) {
        const srvLines = activeServices.slice(0, 6).map((s: any) => {
          const label = String(s.name || s.title || "Serviço").trim();
          const dur = s.duration_minutes ? ` (${s.duration_minutes} min)` : "";
          const price =
            typeof s.price_cents === "number" && s.price_cents > 0
              ? ` — ${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(s.price_cents / 100)}`
              : "";
          return `- ${label}${dur}${price}`;
        });
        toolSnippets.push(`Serviços e procedimentos ativos para agendamento:\n${srvLines.join("\n")}`);
      }
      const upcomingBusy = ((busyApptsRes as any)?.data || []).filter((a: any) => a?.starts_at);
      if (upcomingBusy.length > 0) {
        const busyStr = upcomingBusy
          .slice(0, 5)
          .map((a: any) => new Date(a.starts_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }))
          .join(", ");
        toolSnippets.push(`Horários já ocupados na agenda (ofereça janelas livres diferentes destas): ${busyStr}`);
      }
    } catch {
      // fallback silencioso
    }
  }

  if (
    ["real_estate", "automotive"].includes(nicheId) &&
    (intent === "quote_request" ||
      /(im[oó]vel|apartamento|apto|casa|terreno|alugar|comprar|carro|moto|suv|sedan|ve[ií]culo|ano|troca|financia|pre[cç]o|valor|visita)/i.test(
        normalizedMsg,
      ))
  ) {
    try {
      const { data: classifiedRows } = await db
        .from("classifieds")
        .select("id, title, description, price_cents, category, sub_category, deal_type, city, neighborhood, specs, status")
        .eq("store_id", storeId)
        .in("status", ["active", "published"])
        .limit(24);
      toolsExecuted.push("search_classifieds");
      if (Array.isArray(classifiedRows) && classifiedRows.length > 0) {
        const searchSource = `${dossier.demanda_principal || ""} ${latestMessageText}`.toLowerCase();
        const wantsRent = /\b(alug|loca[cç][aã]o)\b/i.test(searchSource);
        const wantsBuy = /\b(compr|venda|financia|fgts)\b/i.test(searchSource);
        const queryTokens = searchSource
          .replace(/[^\p{L}\p{N}\s]/gu, " ")
          .split(/\s+/)
          .filter((t) => t.length >= 3 && !["quero", "procuro", "tem", "para", "com", "valor", "preco", "preço"].includes(t));

        const scored = classifiedRows
          .map((c: any) => {
            const hay = `${c.title || ""} ${c.description || ""} ${c.sub_category || ""} ${c.neighborhood || ""} ${c.city || ""} ${JSON.stringify(c.specs || {})}`.toLowerCase();
            let score = 0;
            for (const tk of queryTokens) {
              if (hay.includes(tk)) score += 3;
            }
            const dealLower = String(c.deal_type || "").toLowerCase();
            if (wantsRent && (dealLower.includes("rent") || dealLower.includes("alug") || dealLower.includes("loca"))) score += 5;
            if (wantsBuy && (dealLower.includes("sale") || dealLower.includes("vend"))) score += 5;
            return { row: c, score };
          })
          .sort((a, b) => b.score - a.score)
          .slice(0, 6)
          .map((s) => s.row);

        const clsLines = scored.map((c: any) => {
          const priceStr =
            typeof c.price_cents === "number" && c.price_cents > 0
              ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c.price_cents / 100)
              : "Sob consulta";
          const deal = c.deal_type ? ` [${c.deal_type}]` : "";
          const loc = c.neighborhood || c.city ? ` — ${[c.neighborhood, c.city].filter(Boolean).join("/")}` : "";
          return `- ${c.title}${deal}${loc}: ${priceStr}`;
        });
        toolSnippets.push(`Unidades/Anúncios mais compatíveis no portfólio:\n${clsLines.join("\n")}`);
      }
    } catch {
      // fallback silencioso
    }
  }

  if (
    (store?.primary_niche_id === "mobility" ||
      storeSettings.niche === "mobility" ||
      storeSettings.segment === "mobility" ||
      (nicheId as string) === "mobility") &&
    (intent === "quote_request" ||
      /(corrida|motoboy|moto|carro|frete|entrega|km|tarifa|dispon[ií]vel|chamar)/i.test(normalizedMsg))
  ) {
    try {
      const { data: drivers } = await db
        .from("driver_profiles")
        .select("id, vehicle_type, is_online")
        .eq("store_id", storeId)
        .eq("is_online", true)
        .limit(20);
      toolsExecuted.push("check_mobility_fleet");
      const onlineList = Array.isArray(drivers) ? drivers : [];
      const motoCount = onlineList.filter((d: any) => String(d.vehicle_type || "").toLowerCase().includes("moto")).length;
      const carCount = onlineList.length - motoCount;
      toolSnippets.push(
        `Operação Waesy Go (Taxa fixa R$ 0,99 por corrida; piso moto R$ 2,00/km e carro R$ 2,50/km): ${onlineList.length} motorista(s)/entregador(es) online agora (${motoCount} moto, ${carCount} carro). Para simular ou chamar na hora, direcione o cliente para ${store?.slug ? `https://waesy.com.br/app/${store.slug}` : "o aplicativo oficial"}.`,
      );
    } catch (err: any) {
      console.warn("[whatsapp-ai-orchestrator] check_mobility_fleet failed:", err?.message || err);
    }
  }

  if (
    (primaryLead?.id || threadCustomerId) &&
    /(or[cç]amento|proposta|cota[cç][aã]o|status|aprovad)/i.test(normalizedMsg)
  ) {
    try {
      let quoteQuery = db
        .from("quotes")
        .select("id, quote_number, status, total_cents, valid_until")
        .eq("store_id", storeId);
      quoteQuery = primaryLead?.id
        ? quoteQuery.eq("lead_id", primaryLead.id)
        : quoteQuery.eq("customer_id", threadCustomerId);
      const { data: quoteRows } = await quoteQuery.order("created_at", { ascending: false }).limit(3);
      toolsExecuted.push("check_quotes_status");
      if (Array.isArray(quoteRows) && quoteRows.length > 0) {
        const qLines = quoteRows.map((q: any) => {
          const total =
            typeof q.total_cents === "number"
              ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(q.total_cents / 100)
              : "Sob consulta";
          return `#${q.quote_number || String(q.id).slice(0, 6)} (${q.status} — ${total})`;
        });
        quotesConsulted.push(...qLines);
        toolSnippets.push(`Orçamentos registrados para este cliente: ${qLines.join("; ")}`);
      }
    } catch (err: any) {
      console.warn("[whatsapp-ai-orchestrator] check_quotes_status failed:", err?.message || err);
    }
  }

  if (/(pedido|rastreio|entrega|compra|status)/i.test(normalizedMsg) && phoneDigits.length >= 8) {
    try {
      const ord = await toolGetOrderStatus({ storeId, customerPhone: phoneDigits });
      toolsExecuted.push("check_order_status");
      if (ord.orders && ord.orders.length > 0) {
        toolSnippets.push(
          `Pedidos encontrados: ${ord.orders.map((o: any) => `${o.displayId} (${o.statusLabel}, ${o.totalDisplay})`).join("; ")}`,
        );
      }
    } catch (err: any) {
      console.warn("[whatsapp-ai-orchestrator] toolGetOrderStatus failed:", err?.message || err);
    }
  }

  if (activeStoreUnits.length > 1) {
    const unitLines = activeStoreUnits.map(
      (u: any) =>
        `${u.label} (${[u.city, u.state].filter(Boolean).join("/") || "unidade"} — ${(u.operational_status || "open") === "open" ? "aberta" : u.operational_status})`,
    );
    toolSnippets.push(
      `UNIDADES/LOJAS ATIVAS DA MARCA (${activeStoreUnits.length}): ${unitLines.join("; ")}. Sempre pergunte ou confirme qual unidade/loja o cliente prefere antes de confirmar estoque, entrega ou atendimento presencial.`,
    );
  } else if (activeStoreUnits.length === 1) {
    const u = activeStoreUnits[0];
    toolSnippets.push(
      `Unidade principal: ${u.label}${u.address ? ` — ${u.address}` : ""}${u.city ? ` (${u.city})` : ""}.`,
    );
  }

  // Alerta de Lead "Sem Proposta" quando cliente já conversou (sondagem >= 50%) e cobra orçamento sem proposta criada
  let missingProposalAlertTriggered = false;
  if (
    crmProposalStatus === "none" &&
    sondagem.completionPct >= 50 &&
    /(proposta|or[cç]amento|cotou|cota[cç][aã]o|aguardando|demor|cad[eê]|valor)/i.test(normalizedMsg)
  ) {
    missingProposalAlertTriggered = true;
    await db.from("chat_messages").insert({
      store_id: storeId,
      thread_id: threadId,
      message: `[ALERTA IA — SEM PROPOSTA NO KANBAN]: Cliente já informou ${sondagem.completedCount}/${sondagem.totalCount} pilares da sondagem e aguarda envio de proposta.`,
      message_type: "system_event",
      is_staff_reply: true,
      payload: {
        is_whisper: true,
        ai_alert: "missing_proposal",
        lead_id: primaryLead?.id || null,
        sondagem_pct: sondagem.completionPct,
      },
    }).then(() => null, () => null);
  }

  // Emergência universal multi-nicho / escalada crítica (com Resumo Executivo de Handoff)
  const universalEmergencyRegex =
    /(emerg[eê]ncia|voo cancelado|perdi o voo|overbooking|preso no aeroporto|dor intensa|sangramento|rea[cç][aã]o al[eé]rgica|falta de ar|febre alta|cobran[cç]a indevida|fraude|golpe|entrega avariada|pedido violado|produto estragado|intima[cç][aã]o urgente|oficial de justi[cç]a)/i;
  if (universalEmergencyRegex.test(normalizedMsg)) {
    const staffLabel = isTourism ? "Agência" : "Equipe";
    const execSummary = buildExecutiveHandoffSummary({
      leadName: params.customerName || primaryLead?.full_name || "Cliente",
      phone: phoneDigits,
      nicheId,
      priority: "urgent",
      targetDepartment: "suporte_emergencia",
      summaryReason: `Emergência detectada pela IA: "${latestMessageText.slice(0, 140)}"`,
      dossier,
      sondagemPct: sondagem.completionPct,
      crmProposalStatus,
      quotesConsulted,
      recentHighlights: recentWindow.slice(-4).map((m) => `${m.is_staff_reply ? staffLabel : "Cliente"}: ${m.message.slice(0, 120)}`),
    });
    await toolHandoffToHuman({
      storeId,
      threadId,
      targetDepartment: "suporte_emergencia",
      priority: "urgent",
      summaryReason: `Emergência detectada pela IA na mensagem: "${latestMessageText.slice(0, 140)}"`,
      executiveSummary: execSummary as unknown as Record<string, unknown>,
    });
    toolsExecuted.push("handoff_to_human");
    handoffTriggered = true;
  }

  // 6. Invoca motor Copilot multinicho enriquecido com Memória em 3 Camadas, Skill, Anúncio, Sondagem e Tools
  const dossierSummaryParts = [
    dossier.demanda_principal ? `Demanda Principal: ${dossier.demanda_principal}` : null,
    dossier.itens_ou_servico && dossier.itens_ou_servico.length > 0
      ? `Itens/Serviço: ${dossier.itens_ou_servico.join(", ")}`
      : null,
    dossier.modalidade_atendimento ? `Modalidade: ${dossier.modalidade_atendimento}` : null,
    dossier.horario_ou_prazo ? `Horário/Prazo: ${dossier.horario_ou_prazo}` : null,
    isTourism && (dossier.demanda.origem || (primaryLead as any)?.custom_fields?.origin_city)
      ? `Origem: ${dossier.demanda.origem || (primaryLead as any)?.custom_fields?.origin_city}`
      : null,
    isTourism && (dossier.demanda.destinos.length > 0 || (primaryLead as any)?.destination)
      ? `Destinos: ${dossier.demanda.destinos.length > 0 ? dossier.demanda.destinos.join(", ") : (primaryLead as any)?.destination}`
      : null,
    isTourism && (dossier.demanda.data_ida || (primaryLead as any)?.travel_start)
      ? `Ida: ${dossier.demanda.data_ida || (primaryLead as any)?.travel_start}${(dossier.demanda.data_volta || (primaryLead as any)?.travel_end) ? ` | Volta: ${dossier.demanda.data_volta || (primaryLead as any)?.travel_end}` : ""}`
      : null,
    roomsContextSummary || (
      isTourism && (dossier.demanda.adultos || leadRoomsAdults)
        ? `Passageiros: ${dossier.demanda.adultos || leadRoomsAdults} adulto(s)${(dossier.demanda.criancas_idades.length || leadRoomsChildAges.length) ? ` + crianças (${(dossier.demanda.criancas_idades.length ? dossier.demanda.criancas_idades : leadRoomsChildAges).join(",")} anos)` : ""}`
        : null
    ),
    isTourism && (primaryLead as any)?.custom_fields?.meal_plan
      ? `Regime: ${(primaryLead as any).custom_fields.meal_plan}`
      : null,
    isTourism && (primaryLead as any)?.custom_fields?.trip_reason
      ? `Motivo: ${(primaryLead as any).custom_fields.trip_reason}`
      : null,
    dossier.orcamento_estimado ||
    dossier.orcamento.faixa_texto ||
    Number((primaryLead as any)?.estimated_value_cents || (primaryLead as any)?.custom_fields?.estimated_budget_cents || 0) > 0
      ? `Orçamento: ${
          dossier.orcamento_estimado ||
          dossier.orcamento.faixa_texto ||
          `R$ ${(Number((primaryLead as any)?.estimated_value_cents || (primaryLead as any)?.custom_fields?.estimated_budget_cents || 0) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
        }`
      : null,
    dossier.forma_pagamento || dossier.orcamento.forma_pagamento
      ? `Pagamento: ${dossier.forma_pagamento || dossier.orcamento.forma_pagamento}`
      : null,
    dossier.limitacoes.length > 0 ? `Limitações: ${dossier.limitacoes.join("; ")}` : null,
    dossier.oportunidades.length > 0 ? `Oportunidades: ${dossier.oportunidades.join("; ")}` : null,
    dossier.comandos_detectados.length > 0 ? `Comandos do cliente: ${dossier.comandos_detectados.join(", ")}` : null,
  ].filter(Boolean);

  const isInstagramChannel = String(threadMeta?.channel || "").toLowerCase() === "instagram";
  const orchestratorContext = [
    isInstagramChannel
      ? "Canal Atual: Instagram Direct (responda de forma direta e natural como DM; não redirecione para WhatsApp salvo necessidade real de envio de arquivo pesado)."
      : "Canal Atual: WhatsApp (responda como especialista humano da loja, sem clichês de bot e sem repetir perguntas já respondidas em áudios/imagens).",
    `Skill Ativa: ${skillUsed.name} (${skillUsed.slug})`,
    `Diretriz da Skill: ${skillUsed.systemPrompt}`,
    dossierSummaryParts.length > 0 ? `Ficha Estruturada do Lead: ${dossierSummaryParts.join(" | ")}` : null,
    rollingSummary ? `Resumo Compactado Anterior: ${rollingSummary}` : null,
    ragSnippets.length > 0 ? `Memória Semântica Relevante:\n${ragSnippets.join("\n")}` : null,
    adAttributionContext ? `Origem do Anúncio: ${adAttributionContext}` : null,
    activeStageContext,
    `Status Proposta CRM: ${crmProposalStatus === "sent" ? (liveProposalSignal ? `PROPOSTA JÁ ENVIADA (detectada ao vivo via ${liveProposalSignal})` : "PROPOSTA JÁ ENVIADA") : crmProposalStatus === "draft" ? "RASCUNHO EM PREPARO" : "NENHUMA PROPOSTA ENVIADA AINDA"}`,
    `Sondagem (${sondagem.completedCount}/${sondagem.totalCount}): ${sondagem.pillars.map((p) => `${p.label}=${p.completed ? "OK" : "FALTA"}`).join(", ")}`,
    sondagem.nextMissingPillar
      ? `Próximo pilar faltante (faça no máximo 1 pergunta leve sobre isto): ${sondagem.nextMissingPillar.label} (${sondagem.nextMissingPillar.hint})`
      : "Sondagem completa: valide o resumo e encaminhe para emissão/proposta/fechamento.",
    store?.slug ? `Link do App Próprio da empresa: https://waesy.com.br/app/${store.slug}` : null,
    toolSnippets.length > 0 ? `Dados consultados em tempo real:\n${toolSnippets.join("\n")}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  const copilotInsight = await buildMultiNicheCopilotContextAndReply({
    db,
    storeId,
    threadId,
    latestMessageText: params.latestMessageText,
    orchestratorContext,
    persistToThread: false,
  });

  const rawReplyText = handoffTriggered
    ? "Já acionei nossa equipe de atendimento prioritário com o resumo completo da sua solicitação para te atender agora mesmo."
    : copilotInsight.suggestedReply;
  const replyText = sanitizeAiSmellFromWhatsAppReply(applyOutputDlpFirewall(rawReplyText));

  // 7. Auto-sincronização contínua do card do Lead no Kanban CRM conforme avanço da sondagem
  if (
    primaryLead?.id &&
    (sondagem.completedCount > 0 || Boolean(dossier.demanda_principal) || copilotInsight.buyerIntent === "hot")
  ) {
    const prevCustom =
      primaryLead.custom_fields && typeof primaryLead.custom_fields === "object"
        ? (primaryLead.custom_fields as Record<string, any>)
        : {};
    const currentPipeline = String((primaryLead as any).pipeline_stage || primaryLead.status || "").toLowerCase();
    const earlyIntakeStages = new Set(["", "new", "novo", "novo_lead", "intake", "lead", "triagem"]);
    const nextPipelineStage =
      crmProposalStatus === "sent" && shouldAdvanceStageOnProposalSent(currentPipeline)
        ? "proposta_enviada"
        : sondagem.completionPct >= 75 && earlyIntakeStages.has(currentPipeline)
          ? "qualificacao"
          : null;

    const leadPatch: Record<string, any> = {
      sondagem_checklist: sondagem,
      structured_dossier: dossier,
      ...(nextPipelineStage ? { pipeline_stage: nextPipelineStage } : {}),
      custom_fields: {
        ...prevCustom,
        ai_sdr_score: copilotInsight.sdrScore,
        ai_buyer_intent: copilotInsight.buyerIntent,
        ai_recommended_next_step: copilotInsight.recommendedNextStep,
        ...(liveProposalDetectedAt
          ? {
              proposal_status: "sent",
              proposal_sent_at: prevCustom.proposal_sent_at || liveProposalDetectedAt,
              proposal_detection_source: liveProposalSignal || "live_whatsapp",
            }
          : {}),
        ...(dossier.demanda_principal ? { primary_demand: dossier.demanda_principal } : {}),
        ...(dossier.modalidade_atendimento ? { fulfillment_mode: dossier.modalidade_atendimento } : {}),
        ...(dossier.forma_pagamento ? { payment_preference: dossier.forma_pagamento } : {}),
      },
      updated_at: new Date().toISOString(),
    };
    if (isTourism && dossier.demanda.destinos.length > 0 && !primaryLead.destination) {
      leadPatch.destination = dossier.demanda.destinos.join(", ");
    }
    await db
      .from("leads_crm")
      .update(leadPatch)
      .eq("id", primaryLead.id)
      .eq("store_id", storeId)
      .then(() => null, () => null);
  }

  return {
    replyText,
    replyChunks: splitWhatsAppReplyNaturally(replyText),
    skillUsed,
    sondagem,
    copilotInsight,
    toolsExecuted,
    handoffTriggered,
    crmProposalStatus,
    missingProposalAlertTriggered,
    adAttributionContext,
    dossier,
    generatedProposal,
  };
}

/**
 * Faz upload seguro de áudio base64/Buffer no bucket privado `chat-media-private`
 * e retorna URL assinada compatível com Meta Cloud API e Evolution API v2.
 */
export async function uploadVoiceAudioToPrivateStorage(params: {
  db: SupabaseClient;
  storeId: string;
  audioDataUriOrBuffer: string | Uint8Array;
  mimeType?: string;
}): Promise<{ signedUrl: string; storagePath: string } | null> {
  try {
    let bytes: Uint8Array;
    let resolvedMime = params.mimeType || "audio/mpeg";
    if (typeof params.audioDataUriOrBuffer === "string") {
      const match = params.audioDataUriOrBuffer.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        resolvedMime = match[1] || resolvedMime;
        bytes = Buffer.from(match[2], "base64");
      } else {
        bytes = Buffer.from(params.audioDataUriOrBuffer, "base64");
      }
    } else {
      bytes = params.audioDataUriOrBuffer;
    }

    const ext = resolvedMime.includes("ogg") || resolvedMime.includes("opus") ? "ogg" : "mp3";
    const storagePath = `${params.storeId}/tts/${randomUUID()}.${ext}`;
    const { error: uploadErr } = await params.db.storage
      .from("chat-media-private")
      .upload(storagePath, bytes, {
        contentType: resolvedMime,
        upsert: false,
      });

    if (uploadErr) {
      console.warn("[whatsapp-ai-orchestrator] Falha ao subir áudio TTS no storage:", uploadErr.message);
      return null;
    }

    const { data: signedData, error: signErr } = await params.db.storage
      .from("chat-media-private")
      .createSignedUrl(storagePath, 60 * 60 * 24 * 7); // 7 dias

    if (signErr || !signedData?.signedUrl) {
      return null;
    }

    return { signedUrl: signedData.signedUrl, storagePath };
  } catch (err) {
    console.warn("[whatsapp-ai-orchestrator] Exceção no upload de áudio TTS:", err);
    return null;
  }
}
