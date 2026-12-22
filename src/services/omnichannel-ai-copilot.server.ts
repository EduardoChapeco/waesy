import { getUnifiedNicheSpec, resolveUnifiedNicheId } from "@/lib/niches/niche-ssot";
import { sanitizeAiSmellFromWhatsAppReply } from "@/lib/ai/niche-agent-engine";
import { parseTravelIntentDeterministically } from "@/lib/travel/travel-intent-parser";
import {
  looksLikeRawImportedTranscript,
  sanitizeExtractedDestinationFragment,
  sanitizeExtractedPersonName,
} from "@/lib/travel/lead-display-sanitizer";
import { normalizeDestinationTagList } from "@/lib/travel/opportunity-matching-engine";
import { resolveContactDisplayName, resolveContactFirstName } from "@/lib/atendimento/contact-display-name";
import { reconcileFlightDates, sanitizeTripRange, normalizeExtractedFlights } from "@/lib/travel/trip-dates";
import {
  buildFallbackSdrReply,
  buildSdrKnownFacts,
  formatSdrKnownFactsBlock,
  hasRepeatedKnownQuestion,
  listMissingSdrFields,
} from "@/lib/atendimento/sdr-known-facts";
import { buildBrazilPhoneVariants, sanitizePhoneDigits } from "@/lib/phone-match";
import { executeUnifiedAiCall } from "@/services/api-orchestrator.functions";
import { toolGetTourismAviationPolicies, toolLookupTourismPackages } from "@/services/whatsapp-ai-agent-tools.server";
import { buildOperationalStoreAiBrief } from "@/services/store-knowledge.server";

export type CopilotBuyerIntent = "hot" | "warm" | "cold" | "support" | "financial";

export interface MultiNicheCopilotInsight {
  suggestedReply: string;
  buyerIntent: CopilotBuyerIntent;
  sdrScore: number;
  detectedObjections: string[];
  recommendedNextStep: string;
  nicheId: string;
  catalogMatchTitle: string | null;
  aiProviderUsed: string;
  usedAi: boolean;
  fallbackReason?: string | null;
  generatedAt: string;
}

export interface ExtractedFlightLeg {
  leg: "ida" | "volta" | string;
  airline: string | null;
  flight_number: string | null;
  origin_iata: string | null;
  destination_iata: string | null;
  departure_date: string | null;
  arrival_date: string | null;
  departure_time: string | null;
  arrival_time: string | null;
}

export interface LeadDossierAiExtractionPreview {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  title: string | null;
  destination: string | null;
  originCity: string | null;
  travelStart: string | null;
  travelEnd: string | null;
  /** Trechos aereos extraidos (datas e horarios de ida/volta). */
  flights?: ExtractedFlightLeg[];
  interestType: string | null;
  paxAdults: number | null;
  paxChildren: number | null;
  estimatedValueCents: number | null;
  notesSummary: string | null;
  nicheId: string;
  nicheFields: Record<string, string | number | boolean | null>;
  source: "llm" | "deterministic";
  usedAi: boolean;
  aiError?: string | null;
  messagesAnalyzed: number;
  hadAudioOrMedia: boolean;
  extractedFieldKeys: string[];
  confidenceNotes: string[];
}

export function buildNichePersonaDirectives(nicheId: string): {
  roleLabel: string;
  keyFocus: string;
  closingQuestion: string;
} {
  switch (nicheId) {
    case "tourism":
      return {
        roleLabel: "Consultor Especialista em Viagens e Roteiros",
        keyFocus: "destino, período/datas, origem, quantidade de adultos/crianças e padrão de hospedagem/aéreo",
        closingQuestion: "Qual período e quantas pessoas viajariam com você para eu já montar a melhor opção?",
      };
    case "healthcare":
      return {
        roleLabel: "Concierge de Atendimento & Agendamento Médico",
        keyFocus: "especialidade/consulta ou exame buscado, convênio ou particular e melhor janela de horário",
        closingQuestion: "Prefere consultar os horários disponíveis ainda esta semana para garantirmos sua consulta?",
      };
    case "dental":
      return {
        roleLabel: "Concierge Odontológico & Avaliação Clínica",
        keyFocus: "procedimento odontológico ou avaliação desejada, urgência clínica, convênio/particular e horário",
        closingQuestion: "Qual período do dia fica melhor para agendarmos sua avaliação com o dentista?",
      };
    case "aesthetics_clinic":
      return {
        roleLabel: "Consultor de Estética Avançada & Bem-Estar",
        keyFocus: "procedimento facial/corporal desejado, objetivo estético e disponibilidade para avaliação",
        closingQuestion: "Prefere agendar sua avaliação personalizada esta semana de manhã ou à tarde?",
      };
    case "psychology":
      return {
        roleLabel: "Secretaria Acolhedora de Psicologia & Terapia",
        keyFocus: "modalidade (online ou presencial), público (adulto, infantil ou casal) e disponibilidade de agenda",
        closingQuestion: "Você prefere atendimento online ou presencial, e qual dia/período se encaixa melhor na sua rotina?",
      };
    case "beauty_salon":
      return {
        roleLabel: "Concierge de Salão de Beleza & Agendamento",
        keyFocus: "serviço desejado (corte, mechas, manicure, escova), profissional de preferência e dia/horário",
        closingQuestion: "Qual dia e horário você prefere para reservarmos seu atendimento na agenda?",
      };
    case "barbershop":
      return {
        roleLabel: "Recepcionista de Barbearia & Encaixe Rápido",
        keyFocus: "corte, barba ou combo desejado, barbeiro de preferência e horário",
        closingQuestion: "Quer garantir corte + barba em qual horário hoje ou esta semana?",
      };
    case "vet_petshop":
      return {
        roleLabel: "Atendente Veterinário & Pet Shop",
        keyFocus: "espécie/porte do pet, serviço (consulta, vacina, banho e tosa ou ração/medicamento) e horário/entrega",
        closingQuestion: "Qual é o porte do seu pet e prefere agendar horário na clínica ou entrega em casa?",
      };
    case "gastronomy":
      return {
        roleLabel: "Atendente de Pedidos & Reservas",
        keyFocus: "itens do cardápio, restrições/observações, retirada ou entrega (endereço/bairro) e pagamento",
        closingQuestion: "Quer que eu feche seu pedido agora para entrega ou retirada, e qual a forma de pagamento?",
      };
    case "market_perishables":
      return {
        roleLabel: "Atendente de Mercado, Hortifruti & Açougue",
        keyFocus: "lista de itens/quantidades (un ou kg), ponto/corte preferido, endereço de entrega ou retirada e pagamento",
        closingQuestion: "Posso separar esses itens agora para entrega no seu endereço ou você prefere retirar na loja?",
      };
    case "pharmacy":
      return {
        roleLabel: "Atendente de Farmácia & Conveniência",
        keyFocus: "produto/medicamento buscado, necessidade de receita quando aplicável, entrega rápida e forma de pagamento",
        closingQuestion: "Deseja que eu confira a disponibilidade imediata para entrega no seu endereço?",
      };
    case "automotive":
      return {
        roleLabel: "Consultor Automotivo & Oficina SDR",
        keyFocus: "modelo/versão ou serviço automotivo de interesse, ano/faixa de preço, troca/financiamento ou agendamento",
        closingQuestion: "Você avalia veículo na troca/financiamento ou prefere agendar visita/avaliação na loja?",
      };
    case "real_estate":
      return {
        roleLabel: "Corretor e Especialista Imobiliário Consultivo",
        keyFocus: "tipo de imóvel, bairro/região, objetivo (compra ou locação), faixa de valor e disponibilidade para visita",
        closingQuestion: "Você prefere agendar uma visita presencial/por vídeo ou receber a ficha técnica completa e simulação?",
      };
    case "retail":
      return {
        roleLabel: "Consultor de Vendas & Catálogo",
        keyFocus: "produto/modelo, variação (tamanho/cor), disponibilidade em estoque, frete/entrega e condição no PIX/cartão",
        closingQuestion: "Qual variação ou quantidade você precisa para eu separar no estoque e passar o valor com entrega?",
      };
    case "services":
      return {
        roleLabel: "Especialista de Triagem Técnica e Orçamentos",
        keyFocus: "escopo do serviço/atendimento, urgência, localidade e melhor horário na agenda",
        closingQuestion: "Qual o melhor dia e horário para encaixarmos na agenda ou avançarmos com seu orçamento detalhado?",
      };
    case "law_firm":
      return {
        roleLabel: "Assistente de Triagem Jurídica & Agendamento",
        keyFocus: "área do direito envolvida, existência de prazo/intimação urgente e agendamento com advogado especialista",
        closingQuestion: "Há algum prazo ou audiência próxima? Posso verificar um horário com nosso advogado especialista?",
      };
    case "accounting":
      return {
        roleLabel: "Consultor de Atendimento Contábil & Fiscal",
        keyFocus: "porte/regime tributário (MEI, Simples, Lucro Presumido ou PF), demanda principal e urgência fiscal",
        closingQuestion: "Sua demanda é para abertura, migração contábil ou regularização? Posso encaminhar nossa proposta?",
      };
    case "education":
      return {
        roleLabel: "Consultor de Matrículas & Secretaria Acadêmica",
        keyFocus: "curso ou turma de interesse, modalidade (presencial ou online), turno e condições de matrícula",
        closingQuestion: "Qual turno ou modalidade fica melhor para você conhecer a grade e garantir sua vaga?",
      };
    case "events":
      return {
        roleLabel: "Concierge de Eventos, Ingressos & Credenciamento",
        keyFocus: "evento/data de interesse, setor/lote desejado, quantidade de ingressos e forma de pagamento",
        closingQuestion: "Quantos ingressos e qual setor você prefere para eu confirmar o lote disponível?",
      };
    case "organizations":
      return {
        roleLabel: "Atendente Institucional & Relacionamento com Associados",
        keyFocus: "assunto institucional (filiação, benefícios, convênios ou secretaria) e identificação do solicitante",
        closingQuestion: "Você já é associado/membro ou gostaria de conhecer os benefícios para adesão?",
      };
    case "generic":
    default:
      return {
        roleLabel: "Consultor Comercial Omnichannel SDR",
        keyFocus: "necessidade principal, prazo desejado, orçamento e próximo passo claro para fechamento",
        closingQuestion: "Como prefere seguir — posso enviar a proposta organizada com condições ou tirar alguma dúvida específica?",
      };
  }
}

function formatTranscriptBlockFromMessages(messages: Array<Record<string, any>>, maxLineLen = 600): string {
  return messages
    .map((m) => {
      const role = m.is_staff_reply ? "Atendente" : "Cliente";
      const baseText = String(m.message || "").trim();
      const transcript =
        typeof m.payload?.transcript === "string" && m.payload.transcript.trim()
          ? `[Áudio transcrito: ${m.payload.transcript.trim()}]`
          : "";
      const visionSummary =
        typeof m.payload?.vision_summary === "string" && m.payload.vision_summary.trim()
          ? `[Print/Mídia analisada: ${m.payload.vision_summary.trim()}]`
          : "";
      const line = [baseText, transcript, visionSummary].filter(Boolean).join(" ");
      return `${role}: ${line}`.slice(0, maxLineLen);
    })
    .join("\n");
}

function inferIntentAndScoreHeuristic(messages: Array<Record<string, any>>, hasOpenLead: boolean): {
  buyerIntent: CopilotBuyerIntent;
  sdrScore: number;
  objections: string[];
} {
  const customerText = messages
    .filter((m) => !m.is_staff_reply)
    .map((m) => `${m.message || ""} ${m.payload?.transcript || ""} ${m.payload?.vision_summary || ""}`)
    .join(" ")
    .toLowerCase();

  const objections: string[] = [];
  if (/(caro|desconto|menor|parcela|entrada|orçamento|orcamento|preço|preco)/i.test(customerText)) {
    objections.push("Sensibilidade a preço / condição");
  }
  if (/(depois|pensar|ver com|marido|esposa|família|familia|sócios)/i.test(customerText)) {
    objections.push("Decisão compartilhada / prazo");
  }
  if (/(cancel|reembolso|reclama|atraso|problema|erro|sac)/i.test(customerText)) {
    return { buyerIntent: "support", sdrScore: 60, objections };
  }
  if (/(pix|boleto|fatura|pagamento|comprovante|nota fiscal)/i.test(customerText)) {
    return { buyerIntent: "financial", sdrScore: 86, objections };
  }
  if (/(quero|fechar|reservar|contratar|agendar|visita|comprar|pode mandar|disponível|valor|quanto)/i.test(customerText)) {
    return { buyerIntent: "hot", sdrScore: hasOpenLead ? 88 : 82, objections };
  }
  if (customerText.trim().length > 25) {
    return { buyerIntent: "warm", sdrScore: 64, objections };
  }
  return { buyerIntent: "cold", sdrScore: 40, objections };
}

/**
 * Motor Unificado Multi-Nicho do Copiloto IA SDR/BDR.
 * Adapta persona, catálogo real, áudio transcrito (Whisper) e prints (Vision/OCR) dinamicamente ao nicho da loja.
 */
export async function buildMultiNicheCopilotContextAndReply(params: {
  db: any;
  storeId: string;
  threadId: string;
  ownerId?: string;
  customInstruction?: string;
  latestMessageText?: string;
  orchestratorContext?: string;
  persistToThread?: boolean;
}): Promise<MultiNicheCopilotInsight> {
  const {
    db,
    storeId,
    threadId,
    ownerId,
    customInstruction,
    latestMessageText,
    orchestratorContext,
    persistToThread = true,
  } = params;

  const [{ data: store }, { data: thread }, { data: rawMessages }] = await Promise.all([
    db
      .from("stores")
      .select("id, name, primary_niche_id, ai_knowledge_base, settings")
      .eq("id", storeId)
      .maybeSingle(),
    db
      .from("chat_threads")
      .select("id, store_id, customer_id, guest_name, primary_phone_e164, lead_id, department, metadata, attribution")
      .eq("id", threadId)
      .eq("store_id", storeId)
      .maybeSingle(),
    db
      .from("chat_messages")
      .select("id, message, message_type, is_staff_reply, created_at, payload")
      .eq("thread_id", threadId)
      .order("created_at", { ascending: false })
      .limit(40),
  ]);

  const messages = [...(rawMessages || [])].reverse();
  if (!thread?.id) {
    throw new Error("Conversa não encontrada para análise do Copiloto.");
  }
  if (messages.length === 0 && !String(latestMessageText || "").trim() && !String(customInstruction || "").trim()) {
    throw new Error("A conversa ainda não possui mensagens para gerar sugestão do Copiloto.");
  }
  const threadMeta = (thread?.metadata && typeof thread.metadata === "object" ? thread.metadata : {}) as Record<string, any>;
  const settings = (store?.settings && typeof store.settings === "object" ? store.settings : {}) as Record<string, any>;
  const storeName = String(store?.name || "Nossa Equipe").trim();
  const operatorProfile = ownerId
    ? await Promise.resolve(db.from("profiles").select("full_name").eq("id", ownerId).maybeSingle())
        .then((r: any) => r?.data || null)
        .catch(() => null)
    : null;
  const operatorFirstName = resolveContactFirstName(operatorProfile?.full_name);

  const rawNiche = String(
    store?.primary_niche_id || (store as any)?.niche || settings.niche || settings.segment || "generic",
  );
  const nicheId = resolveUnifiedNicheId(rawNiche);
  const directives = buildNichePersonaDirectives(nicheId);
  const nicheSpec = getUnifiedNicheSpec(nicheId);

  const lastCustomerMsg = [...messages].reverse().find((m) => !m.is_staff_reply);
  const latestTranscript = typeof lastCustomerMsg?.payload?.transcript === "string" ? lastCustomerMsg.payload.transcript : "";
  const cleanLatestCustomerText = String(latestMessageText || "").trim();
  const queryText = cleanLatestCustomerText || latestTranscript || lastCustomerMsg?.message || customInstruction || "informações";

  // Carrega catálogo real do tenant e unidades ativas (sempre dados reais do banco)
  const [listingsRes, tourismPkgs, linkedLeadRes, copilotUnitsRes] = await Promise.all([
    Promise.resolve(
      db
        .from("store_listings")
        .select("id, title, short_description, price_cents, currency")
        .eq("store_id", storeId)
        .eq("status", "published")
        .limit(10),
    ).catch(() => ({ data: [] })),
    nicheId === "tourism"
      ? toolLookupTourismPackages({ storeId, query: queryText, limit: 2 }).catch(() => [])
      : Promise.resolve([]),
    (() => {
      const leadSelect =
        "id, title, status, destination, estimated_value_cents, custom_fields, full_name, travel_start, travel_end, pax_adults, pax_children, children_ages, room_occupancies, sondagem_checklist, origin_city";
      if (thread?.lead_id) {
        return db
          .from("leads_crm")
          .select(leadSelect)
          .eq("id", thread.lead_id)
          .maybeSingle();
      }
      if (thread?.customer_id) {
        return db
          .from("leads_crm")
          .select(leadSelect)
          .eq("store_id", storeId)
          .eq("customer_id", thread.customer_id)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
      }
      const phoneDigits = String(thread?.primary_phone_e164 || "").replace(/\D/g, "");
      if (phoneDigits.length >= 8) {
        return db
          .from("leads_crm")
          .select(leadSelect)
          .eq("store_id", storeId)
          .ilike("phone", `%${phoneDigits.slice(-8)}%`)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
      }
      return Promise.resolve({ data: null });
    })(),
    Promise.resolve(
      db
        .from("store_locations")
        .select("id, label, city, state, operational_status")
        .eq("store_id", storeId)
        .eq("is_active", true)
        .order("is_primary", { ascending: false })
        .limit(10),
    ).catch(() => ({ data: [] })),
  ]);

  const catalogLines: string[] = [];
  let catalogMatchTitle: string | null = null;
  if (Array.isArray(tourismPkgs) && tourismPkgs.length > 0) {
    catalogMatchTitle = tourismPkgs[0].title;
    for (const p of tourismPkgs) {
      catalogLines.push(`${p.title} (${p.destination}) — ${p.priceDisplay} · ${p.installmentTerms}`);
    }
  }
  const storeListings = Array.isArray(listingsRes?.data) ? listingsRes.data : [];
  for (const item of storeListings.slice(0, 6)) {
    if (!catalogMatchTitle) catalogMatchTitle = item.title;
    const priceStr =
      typeof item.price_cents === "number" && item.price_cents > 0
        ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(item.price_cents / 100)
        : "sob consulta";
    catalogLines.push(`${item.title} — ${priceStr}`);
  }

  const copilotUnits = Array.isArray((copilotUnitsRes as any)?.data) ? (copilotUnitsRes as any).data : [];
  if (copilotUnits.length > 1) {
    catalogLines.push(
      `Unidades ativas (${copilotUnits.length}): ${copilotUnits
        .map((u: any) => `${u.label}${u.city ? ` (${u.city})` : ""}`)
        .join(", ")} — confirmar unidade preferida do cliente.`,
    );
  }

  let aviationContext = "";
  if (nicheId === "tourism" && /(anac|bagagem|mala|cancelamento|arrependimento|no-show|atraso)/i.test(queryText)) {
    const aviation = toolGetTourismAviationPolicies();
    aviationContext = aviation.policies
      .slice(0, 2)
      .map((p) => `${p.topic}: ${p.rules[0]}`)
      .join(" | ");
  }

  const attr = (thread?.attribution && typeof thread.attribution === "object" ? thread.attribution : {}) as Record<string, any>;
  const campaignContext = [attr.campaign, attr.adset_name, attr.ad_name, attr.utm_campaign].filter(Boolean).join(" · ");
  const transcriptStr = formatTranscriptBlockFromMessages(messages);
  const leadRow = (linkedLeadRes?.data || null) as Record<string, any> | null;
  const customerFirstName = resolveContactFirstName(
    leadRow?.full_name,
    threadMeta.push_name,
    thread?.guest_name,
  );
  const customerOnlyText = [
    messages
      .filter((m) => !m.is_staff_reply)
      .map((m) =>
        [m.message, m.payload?.transcript, m.payload?.vision_summary]
          .filter((x) => typeof x === "string" && x.trim())
          .join(" "),
      )
      .join("\n"),
    cleanLatestCustomerText,
  ]
    .filter(Boolean)
    .join("\n");
  const knownFacts = buildSdrKnownFacts(customerOnlyText, leadRow, nicheId);
  const missingFields = listMissingSdrFields(knownFacts);
  const sentProposals = messages
    .filter((m) => m.is_staff_reply && String(m.message || "").trim().length >= 120)
    .slice(-3)
    .map((m) => `- ${String(m.message).trim().replace(/\s+/g, " ").slice(0, 500)}`)
    .join("\n");
  const staffAlreadySpoke = messages.some((m) => m.is_staff_reply && String(m.message || "").trim());
  const heuristic = inferIntentAndScoreHeuristic(messages, Boolean(linkedLeadRes?.data?.id));
  const continuousEntries = Array.isArray(settings.continuous_knowledge_entries)
    ? (settings.continuous_knowledge_entries as Array<Record<string, any>>)
        .map((e) => (e?.catalog_title ? `[${e.catalog_title}] ${e.fact}` : String(e?.fact || "")))
        .filter(Boolean)
        .slice(0, 8)
    : [];
  const staticKb = typeof store?.ai_knowledge_base === "string" ? store.ai_knowledge_base.slice(0, 2600) : "";
  const operationalBrief = await buildOperationalStoreAiBrief({
    db,
    storeId,
    queryText,
    includeRag: true,
    maxRagChunks: 4,
  }).catch(() => null);

  const ragKnowledgeBlock =
    operationalBrief && operationalBrief.ragHits.length > 0
      ? `Conhecimento RAG relevante:\n${operationalBrief.ragHits
          .map((h) => `- [${h.document_title}] ${h.content.slice(0, 420)}`)
          .join("\n")}`
      : "";

  const knowledgeBase = [
    operationalBrief?.brandVoiceText ? `Voz da Marca:\n${operationalBrief.brandVoiceText}` : "",
    operationalBrief?.workingHoursText ? `Horários de Atendimento: ${operationalBrief.workingHoursText}` : "",
    operationalBrief?.policiesText ? `Políticas Oficiais:\n${operationalBrief.policiesText}` : "",
    operationalBrief?.knowledgeDirectives || staticKb,
    ragKnowledgeBlock,
    continuousEntries.length > 0 ? `Fatos aprendidos:\n- ${continuousEntries.join("\n- ")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const historyWithLatest =
    transcriptStr && cleanLatestCustomerText && !transcriptStr.includes(cleanLatestCustomerText.slice(0, 80))
      ? `${transcriptStr}\nCliente: ${cleanLatestCustomerText}`
      : transcriptStr || `Cliente: ${queryText}`;

  const aiRes = await executeUnifiedAiCall({
    storeId,
    ownerId,
    feature: "omnichannel_sdr_copilot",
    taskType: "fast_json",
    responseFormat: "json_object",
    temperature: 0.4,
    maxTokens: 700,
    systemPrompt: `Você é ${operatorFirstName ? `${operatorFirstName}, ` : ""}${directives.roleLabel} (${nicheSpec.copilotProfile.systemPersona}) da empresa ${storeName} (Nicho: ${nicheSpec.label}, Tom: ${nicheSpec.copilotProfile.tone}, Foco de qualificação: ${directives.keyFocus}).
Regras:
- ${(nicheSpec.copilotProfile.sdrRules || []).slice(0, 3).join("\n- ")}
- Apresente-se pelo nome do atendente${operatorFirstName ? ` (${operatorFirstName})` : ""}, e só quando ainda não houve fala do atendente no histórico. Nunca assine apenas como empresa.
- Trate o cliente ${customerFirstName ? `por "${customerFirstName}"` : "sem nome (apenas \"Olá!\")"}. NUNCA use número de telefone como nome.
- NUNCA pergunte algo que conste em FATOS JÁ INFORMADOS. Pergunte no máximo 1 ou 2 itens de CAMPOS FALTANTES; se não falta nada, avance (proposta, objeção, fechamento).
- Considere as PROPOSTAS JÁ ENVIADAS: não reapresente o mesmo; responda a partir delas.
- Siga rigorosamente o bloco [CONTEXTO DO ORQUESTRADOR, SKILLS, MEMÓRIA & FERRAMENTAS] quando presente, sem expor rótulos técnicos internos ao cliente.
- Escreva como um especialista humano real no WhatsApp: direto, natural, empático e conciso (2 a 4 frases curtas).
- PROIBIDO usar vícios de IA: jamais comece com "Com certeza!", "Certamente!", "Perfeito!", "Compreendo perfeitamente" ou "Como posso ajudar você hoje?", jamais use asteriscos duplos (**texto** — use apenas *texto* pontual quando necessário) e jamais despeje listas numeradas longas.
- Se o cliente fez uma pergunta objetiva (preço, vaga, prazo, item, condição), responda primeiro de forma clara com os dados reais do catálogo/agenda abaixo, e encerre com no máximo 1 pergunta natural que avance o atendimento.
- Nunca invente preços, links ou estoque que não constem no catálogo real abaixo.
- Se houver transcrições de áudio ou prints/PDFs analisados no histórico, trate o conteúdo deles exatamente como fala direta do cliente.
- Retorne JSON estrito:
{
  "suggestedReply": "texto pronto para o atendente enviar ao cliente",
  "buyerIntent": "hot" | "warm" | "cold" | "support" | "financial",
  "sdrScore": número 0..100,
  "detectedObjections": ["objeção opcional"],
  "recommendedNextStep": "próxima ação tática curta para o atendente",
  "catalogMatchTitle": "título exato do item do catálogo relacionado ou null"
}`,
    userPrompt: `Cliente: ${customerFirstName || "(nome não informado)"}
FATOS JÁ INFORMADOS:
${formatSdrKnownFactsBlock(knownFacts)}
CAMPOS FALTANTES: ${missingFields.length > 0 ? missingFields.join(", ") : "nenhum"}
PROPOSTAS JÁ ENVIADAS PELO ATENDENTE:
${sentProposals || "- nenhuma"}
Campanha/Origem: ${campaignContext || "Orgânico / Direto"}
Lead CRM ativo: ${linkedLeadRes?.data ? `${linkedLeadRes.data.title || linkedLeadRes.data.destination || "Sim"} (${linkedLeadRes.data.status})` : "Ainda sem ficha vinculada"}
${customInstruction ? `Instrução do atendente: ${customInstruction}` : ""}
Catálogo real da loja:
${catalogLines.length > 0 ? catalogLines.join("\n") : "Nenhum item listado; qualifique a necessidade do cliente."}
${knowledgeBase ? `Base de conhecimento da loja:\n${knowledgeBase}` : ""}
${aviationContext ? `Normas ANAC:\n${aviationContext}` : ""}
${orchestratorContext ? `[CONTEXTO DO ORQUESTRADOR, SKILLS, MEMÓRIA & FERRAMENTAS]\n${orchestratorContext}` : ""}
HISTÓRICO DA CONVERSA (incluindo áudios transcritos e prints):
${historyWithLatest}`,
  }).catch(() => ({ content: null, text: "", provider: null, model: "", error: "ai_unavailable" }));

  const nowIso = new Date().toISOString();
  let insight: MultiNicheCopilotInsight | null = null;

  if (aiRes && aiRes.content) {
    try {
      const clean = aiRes.content.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      const parsed = JSON.parse(clean) as Record<string, any>;
      if (typeof parsed.suggestedReply === "string" && parsed.suggestedReply.trim()) {
        const intentVal = parsed.buyerIntent;
        const buyerIntent: CopilotBuyerIntent =
          intentVal === "hot" ||
          intentVal === "warm" ||
          intentVal === "cold" ||
          intentVal === "support" ||
          intentVal === "financial"
            ? intentVal
            : heuristic.buyerIntent;
        const sdrScore =
          typeof parsed.sdrScore === "number" && Number.isFinite(parsed.sdrScore)
            ? Math.max(0, Math.min(100, Math.round(parsed.sdrScore)))
            : heuristic.sdrScore;
        insight = {
          suggestedReply: sanitizeAiSmellFromWhatsAppReply(parsed.suggestedReply.trim()),
          buyerIntent,
          sdrScore,
          detectedObjections: Array.isArray(parsed.detectedObjections)
            ? parsed.detectedObjections.map((x: unknown) => String(x)).filter(Boolean).slice(0, 5)
            : heuristic.objections,
          recommendedNextStep:
            typeof parsed.recommendedNextStep === "string" && parsed.recommendedNextStep.trim()
              ? parsed.recommendedNextStep.trim()
              : "Qualificar interesse e avançar proposta comercial.",
          nicheId,
          catalogMatchTitle:
            typeof parsed.catalogMatchTitle === "string" && parsed.catalogMatchTitle.trim()
              ? parsed.catalogMatchTitle.trim()
              : catalogMatchTitle,
          aiProviderUsed: String((aiRes as any).provider || "llm"),
          usedAi: true,
          fallbackReason: null,
          generatedAt: nowIso,
        };
      }
    } catch {
      // Fall through to deterministic fallback using real context
    }
  }

  if (!insight) {
    insight = {
      suggestedReply: buildFallbackSdrReply({
        customerFirstName,
        operatorFirstName,
        storeName,
        facts: knownFacts,
        alreadyIntroduced: staffAlreadySpoke,
        catalogSnippet: catalogLines.length > 0 ? `Temos disponível: ${catalogLines[0]}.` : undefined,
        nicheClosingQuestion: nicheId === "tourism" ? undefined : directives.closingQuestion,
      }),
      buyerIntent: heuristic.buyerIntent,
      sdrScore: heuristic.sdrScore,
      detectedObjections: heuristic.objections,
      recommendedNextStep:
        heuristic.buyerIntent === "hot"
          ? "Enviar proposta/condições e avançar fechamento"
          : "Confirmar parâmetros principais do pedido e criar/atualizar lead",
      nicheId,
      catalogMatchTitle,
      aiProviderUsed: "fallback_deterministic",
      usedAi: false,
      fallbackReason:
        typeof (aiRes as any)?.error === "string" && (aiRes as any).error
          ? `Provedor de IA indisponível (${(aiRes as any).error}); resposta montada por regras determinísticas.`
          : "Provedor de IA indisponível no momento; resposta montada por regras determinísticas.",
      generatedAt: nowIso,
    };
  }

  // Guarda final: resposta nunca chama o cliente por telefone nem repete perguntas ja respondidas.
  const hasPhoneInGreeting = /\+?\d[\d\s().-]{9,}\d/.test(insight.suggestedReply.slice(0, 80));
  const repeatsKnown = hasRepeatedKnownQuestion(insight.suggestedReply, knownFacts);
  if (hasPhoneInGreeting || repeatsKnown) {
    insight.suggestedReply = buildFallbackSdrReply({
      customerFirstName,
      operatorFirstName,
      storeName,
      facts: knownFacts,
      alreadyIntroduced: staffAlreadySpoke,
      catalogSnippet: catalogLines.length > 0 ? `Temos disponível: ${catalogLines[0]}.` : undefined,
      nicheClosingQuestion: nicheId === "tourism" ? undefined : directives.closingQuestion,
    });
    insight.aiProviderUsed = "fallback_deterministic";
    insight.usedAi = false;
    insight.fallbackReason =
      insight.fallbackReason ||
      "Resposta ajustada por regras determinísticas para evitar repetição de dados já coletados.";
  }

  if (persistToThread && thread?.id && insight.usedAi) {
    await db
      .from("chat_threads")
      .update({
        metadata: {
          ...threadMeta,
          ai_copilot_suggestion: {
            ...insight,
            createdAt: nowIso,
          },
        },
      })
      .eq("id", threadId)
      .eq("store_id", storeId)
      .then(() => null, () => null);
  }

  return insight;
}

/**
 * Consolida histórico completo do chat (incluindo áudios transcritos e prints analisados),
 * extrai campos estruturados para o nicho da loja e aplica na ficha do Lead (`leads_crm`) sob confirmação.
 */
export async function extractLeadDossierFromThreadServer(params: {
  db: any;
  storeId: string;
  threadId?: string | null;
  leadId?: string | null;
  ownerId?: string;
  apply?: boolean;
  overwriteExisting?: boolean;
  requireConnectedWhatsApp?: boolean;
}): Promise<{
  preview: LeadDossierAiExtractionPreview;
  applied: boolean;
  leadId: string | null;
  threadId: string;
}> {
  const {
    db,
    storeId,
    threadId,
    leadId,
    ownerId,
    apply = false,
    overwriteExisting = false,
    requireConnectedWhatsApp = false,
  } = params;

  if (requireConnectedWhatsApp) {
    const { requireStoreConnectedWhatsApp } = await import(
      "@/lib/whatsapp/whatsapp-connection-ssot.server"
    );
    await requireStoreConnectedWhatsApp(db, storeId);
  }

  let resolvedLead: Record<string, any> | null = null;
  if (leadId) {
    const { data } = await db
      .from("leads_crm")
      .select("*")
      .eq("id", leadId)
      .eq("store_id", storeId)
      .maybeSingle();
    resolvedLead = data;
  }

  let resolvedThread: Record<string, any> | null = null;
  if (threadId) {
    const { data } = await db
      .from("chat_threads")
      .select("*")
      .eq("id", threadId)
      .eq("store_id", storeId)
      .maybeSingle();
    resolvedThread = data;
  } else if (resolvedLead) {
    const digits = sanitizePhoneDigits(resolvedLead.phone || "");
    const variants = buildBrazilPhoneVariants(resolvedLead.phone || "");
    const { data: thByLead } = await db
      .from("chat_threads")
      .select("*")
      .eq("store_id", storeId)
      .eq("lead_id", resolvedLead.id)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();
    if (thByLead) {
      resolvedThread = thByLead;
    } else if (digits.length >= 8 && variants.length > 0) {
      const orClause = variants.map((v) => `primary_phone_e164.eq.${v}`).join(",");
      const { data: thByPhone } = await db
        .from("chat_threads")
        .select("*")
        .eq("store_id", storeId)
        .or(orClause)
        .order("last_message_at", { ascending: false, nullsFirst: false })
        .limit(1)
        .maybeSingle();
      resolvedThread = thByPhone;
    }
  }

  if (!resolvedThread?.id) {
    throw new Error(
      "Nenhuma conversa de WhatsApp vinculada a este lead foi encontrada. Inicie ou receba mensagens no WhatsApp antes de extrair a ficha.",
    );
  }

  if (!resolvedLead && resolvedThread?.lead_id) {
    const { data } = await db
      .from("leads_crm")
      .select("*")
      .eq("id", resolvedThread.lead_id)
      .eq("store_id", storeId)
      .maybeSingle();
    resolvedLead = data;
  }

  const [{ data: store }, messagesRes] = await Promise.all([
    db.from("stores").select("id, name, primary_niche_id, settings").eq("id", storeId).maybeSingle(),
    db
      .from("chat_messages")
      .select("id, message, message_type, is_staff_reply, created_at, payload")
      .eq("thread_id", resolvedThread.id)
      .order("created_at", { ascending: false })
      .limit(35),
  ]);

  const rawNiche = String(
    store?.primary_niche_id || (store as any)?.niche || store?.settings?.niche || store?.settings?.segment || "generic",
  );
  const nicheId = resolveUnifiedNicheId(rawNiche);
  const isTourism = nicheId === "tourism";
  const nicheSpec = getUnifiedNicheSpec(nicheId);
  const messages = [...(messagesRes.data || [])].reverse();

  if (messages.length === 0) {
    throw new Error(
      "A conversa do WhatsApp vinculada não possui mensagens registradas para extração.",
    );
  }

  const transcriptText = formatTranscriptBlockFromMessages(messages);
  if (transcriptText.trim().length < 4) {
    throw new Error(
      "O histórico do WhatsApp não contém texto, transcrição de áudio ou resumo de mídia suficiente para extrair campos.",
    );
  }

  const hadAudioOrMedia = messages.some(
    (m) =>
      typeof m.payload?.transcript === "string" && m.payload.transcript.trim().length > 0 ||
      typeof m.payload?.vision_summary === "string" && m.payload.vision_summary.trim().length > 0 ||
      ["audio", "image", "document"].includes(String(m.message_type || "").toLowerCase()),
  );

  // Extracao precisa de linhas longas (propostas com voos/horarios); o resumo do SDR continua em 600.
  const extractionTranscript = formatTranscriptBlockFromMessages(messages, 1800);
  const customerOnlyText = messages
    .filter((m) => !m.is_staff_reply)
    .map((m) =>
      [m.message, m.payload?.transcript, m.payload?.vision_summary]
        .filter((x) => typeof x === "string" && x.trim())
        .join(" "),
    )
    .join("\n");

  // Extrai ESTRITAMENTE das mensagens reais da conversa (nunca ecoa campos pré-existentes do lead como se fossem do chat).
  const detParsed = parseTravelIntentDeterministically(customerOnlyText, {
    defaultOriginCity: isTourism ? resolvedLead?.origin_city || null : null,
  });
  const safeChatFullName = resolveContactDisplayName(
    detParsed.contact.fullName,
    (resolvedThread?.metadata as Record<string, any> | null)?.push_name,
    resolvedThread?.guest_name,
  );

  const schemaFieldNames = (nicheSpec.dynamicFields?.clientFields || [])
    .map((f) => `${f.key} (${f.label})`)
    .join(", ");

  let aiError: string | null = null;
  let preview: LeadDossierAiExtractionPreview = {
    fullName: safeChatFullName,
    email: detParsed.contact.email || resolvedThread?.guest_email || null,
    phone: detParsed.contact.whatsapp || resolvedThread?.primary_phone_e164 || null,
    title:
      isTourism && detParsed.destinations.length > 0
        ? `Atendimento · ${detParsed.destinations.map((d) => d.label).join(", ")}`
        : null,
    destination:
      isTourism && detParsed.destinations.length > 0
        ? detParsed.destinations.map((d) => d.label).join(", ")
        : null,
    originCity: isTourism ? detParsed.contact.originCity || null : null,
    travelStart: isTourism ? detParsed.period.startDate || null : null,
    travelEnd: isTourism ? detParsed.period.endDate || null : null,
    interestType: null,
    paxAdults: isTourism && detParsed.adultsExplicit ? detParsed.adultsCount : null,
    paxChildren:
      isTourism && ((detParsed.childrenCount ?? 0) > 0 || detParsed.childrenAges.length > 0)
        ? (detParsed.childrenCount ?? 0) || detParsed.childrenAges.length
        : null,
    estimatedValueCents: detParsed.budget.maxTotalBudgetCents || null,
    notesSummary: `Resumo extraído do chat (${messages.length} msg${messages.length > 1 ? "s" : ""})`,
    nicheId,
    nicheFields: {},
    source: "deterministic",
    usedAi: false,
    aiError: null,
    messagesAnalyzed: messages.length,
    hadAudioOrMedia,
    extractedFieldKeys: [],
    confidenceNotes: [`Leitura determinística sobre ${messages.length} mensagem(ns) reais da conversa.`],
  };

  if (transcriptText.trim().length >= 8) {
    const aiRes = await executeUnifiedAiCall({
      storeId,
      ownerId,
      feature: "omnichannel_lead_autofill",
      taskType: "fast_json",
      responseFormat: "json_object",
      temperature: 0.1,
      maxTokens: 1400,
      systemPrompt: `Extraia dados reais do cliente a partir do atendimento para preencher o card do CRM no nicho "${nicheSpec.label}".
Campos esperados para niche_fields: ${schemaFieldNames || "informações comerciais gerais"}.
REGRAS:
- Hoje é ${new Date().toISOString().slice(0, 10)}. Datas sem ano são sempre futuras; a volta nunca é anterior à ida.
- Datas, passageiros e destino vêm SOMENTE de falas do "Cliente". Falas do "Atendente" (propostas, preços, parcelas, datas de ofertas) NÃO são pedidos do cliente.
- EXCEÇÃO para "flights": trechos aéreos (companhia, nº do voo, aeroportos, datas e horários) podem vir de falas do Cliente, de propostas do Atendente ou de prints/PDF analisados. Cada trecho tem sua própria data de saída e de chegada (voo noturno chega no dia seguinte). Ida antes da volta. Não invente horários nem voos.
- Crianças: pax_children é a contagem total mencionada pelo cliente (ex.: "1 criança 13 anos" = 1).
- Nunca use telefone ou número como full_name; se o nome não aparecer, retorne null.
- Nunca invente nomes, datas, valores ou e-mails não mencionados no histórico. Se não souber, retorne null.
- Considere áudios transcritos e resumos de prints como fonte legítima.
Retorne JSON estrito:
{
  "full_name": string | null,
  "email": string | null,
  "phone": string | null,
  "title": string | null,
  "destination": string | null,
  "origin_city": string | null,
  "travel_start": "YYYY-MM-DD" | null,
  "travel_end": "YYYY-MM-DD" | null,
  "flights": [{ "leg": "ida" | "volta", "airline": string | null, "flight_number": string | null, "origin_iata": string | null, "destination_iata": string | null, "departure_date": "YYYY-MM-DD" | null, "arrival_date": "YYYY-MM-DD" | null, "departure_time": "HH:MM" | null, "arrival_time": "HH:MM" | null }],
  "interest_type": string | null,
  "pax_adults": number | null,
  "pax_children": number | null,
  "estimated_value_brl": number | null,
  "notes_summary": string | null,
  "niche_fields": { ... }
}`,
      userPrompt: `Conversa completa (com transcrições e prints):\n${extractionTranscript.slice(-9000)}`,
    }).catch((err: any) => ({
      content: null,
      text: "",
      provider: null,
      model: "",
      error: err?.message || "ai_unavailable",
    }));

    if (aiRes && aiRes.content) {
      try {
        const clean = aiRes.content.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
        const parsed = JSON.parse(clean) as Record<string, any>;
        const estReais = Number(parsed.estimated_value_brl);
        preview = {
          fullName: typeof parsed.full_name === "string" && parsed.full_name.trim() ? parsed.full_name.trim() : preview.fullName,
          email: typeof parsed.email === "string" && parsed.email.includes("@") ? parsed.email.trim() : preview.email,
          phone: typeof parsed.phone === "string" && parsed.phone.trim() ? parsed.phone.trim() : preview.phone,
          title: typeof parsed.title === "string" && parsed.title.trim() ? parsed.title.trim() : preview.title,
          destination: typeof parsed.destination === "string" && parsed.destination.trim() ? parsed.destination.trim() : preview.destination,
          originCity: typeof parsed.origin_city === "string" && parsed.origin_city.trim() ? parsed.origin_city.trim() : preview.originCity,
          travelStart: typeof parsed.travel_start === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.travel_start) ? parsed.travel_start : preview.travelStart,
          travelEnd: typeof parsed.travel_end === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.travel_end) ? parsed.travel_end : preview.travelEnd,
          interestType: typeof parsed.interest_type === "string" && parsed.interest_type.trim() ? parsed.interest_type.trim() : preview.interestType,
          paxAdults: typeof parsed.pax_adults === "number" && parsed.pax_adults > 0 ? Math.round(parsed.pax_adults) : preview.paxAdults,
          paxChildren: typeof parsed.pax_children === "number" && parsed.pax_children >= 0 ? Math.round(parsed.pax_children) : preview.paxChildren,
          estimatedValueCents:
            Number.isFinite(estReais) && estReais > 0 ? Math.round(estReais * 100) : preview.estimatedValueCents,
          notesSummary:
            typeof parsed.notes_summary === "string" && parsed.notes_summary.trim()
              ? parsed.notes_summary.trim()
              : preview.notesSummary,
          nicheId,
          nicheFields:
            parsed.niche_fields && typeof parsed.niche_fields === "object"
              ? (parsed.niche_fields as Record<string, string | number | boolean | null>)
              : {},
          source: "llm",
          usedAi: true,
          aiError: null,
          messagesAnalyzed: messages.length,
          hadAudioOrMedia,
          extractedFieldKeys: [],
          flights: normalizeExtractedFlights(parsed.flights),
          confidenceNotes: [
            hadAudioOrMedia
              ? `Extração consolidada via IA sobre ${messages.length} mensagem(ns), incluindo mídias/áudios transcritos.`
              : `Extração consolidada via IA sobre ${messages.length} mensagem(ns) de texto.`,
          ],
        };
      } catch {
        aiError = "IA devolveu JSON inválido; usada leitura determinística.";
        preview.aiError = aiError;
        preview.confidenceNotes = [...(preview.confidenceNotes || []), aiError];
      }
    } else {
      aiError = typeof (aiRes as any)?.error === "string" ? (aiRes as any).error : "Provedor de IA indisponível";
      preview.aiError = aiError;
      preview.confidenceNotes = [
        ...(preview.confidenceNotes || []),
        `IA indisponível (${aiError}); usada leitura determinística sobre as mensagens reais.`,
      ];
    }
  }

  // Validacao final: nome nunca e telefone nem transcricao; datas coerentes; voos reconciliados com o periodo.
  preview.fullName =
    sanitizeExtractedPersonName(resolveContactDisplayName(preview.fullName, safeChatFullName)) ||
    safeChatFullName;
  if (preview.destination) {
    const cleanDests = preview.destination
      .split(/[,;]+/)
      .map((d) => sanitizeExtractedDestinationFragment(d))
      .filter((d): d is string => Boolean(d));
    preview.destination = cleanDests.length > 0 ? cleanDests.join(", ") : null;
  }
  if (preview.originCity) {
    preview.originCity = sanitizeExtractedDestinationFragment(preview.originCity);
  }
  if (preview.title && (looksLikeRawImportedTranscript(preview.title) || preview.title.length > 100)) {
    preview.title = preview.destination ? `Atendimento · ${preview.destination}` : null;
  }
  {
    const detRange = sanitizeTripRange(detParsed.period.startDate, detParsed.period.endDate);
    let range = sanitizeTripRange(preview.travelStart, preview.travelEnd);
    if (range.adjusted && detRange.start && detRange.end && !detRange.adjusted) {
      range = { ...detRange, adjusted: true, warning: "Datas da IA inconsistentes; usada a leitura determinística." };
    }
    preview.travelStart = range.start;
    preview.travelEnd = range.end;
    if (range.warning) preview.confidenceNotes = [...(preview.confidenceNotes || []), range.warning];

    const rawFlights = Array.isArray(preview.flights) ? preview.flights : [];
    if (rawFlights.length > 0) {
      const rec = reconcileFlightDates(rawFlights, range);
      preview.flights = rec.flights;
      if (rec.warnings.length > 0) {
        preview.confidenceNotes = [...(preview.confidenceNotes || []), ...rec.warnings];
      }
    }
  }

  // Calcula exatamente quais campos reais foram extraídos da conversa (nunca ecoando vazio como sucesso)
  const extractedKeys: string[] = [];
  if (preview.fullName) extractedKeys.push("fullName");
  if (preview.email) extractedKeys.push("email");
  if (preview.phone) extractedKeys.push("phone");
  if (preview.destination) extractedKeys.push("destination");
  if (preview.originCity) extractedKeys.push("originCity");
  if (preview.travelStart) extractedKeys.push("travelStart");
  if (preview.travelEnd) extractedKeys.push("travelEnd");
  if (preview.interestType) extractedKeys.push("interestType");
  if (typeof preview.paxAdults === "number" && preview.paxAdults > 0) extractedKeys.push("paxAdults");
  if (typeof preview.paxChildren === "number" && preview.paxChildren > 0) extractedKeys.push("paxChildren");
  if (typeof preview.estimatedValueCents === "number" && preview.estimatedValueCents > 0) extractedKeys.push("estimatedValueCents");
  if (Array.isArray(preview.flights) && preview.flights.length > 0) extractedKeys.push("flights");
  if (Object.values(preview.nicheFields || {}).some((v) => v !== null && v !== undefined && v !== "")) {
    extractedKeys.push("nicheFields");
  }
  preview.extractedFieldKeys = extractedKeys;

  if (!preview.usedAi && extractedKeys.length === 0) {
    throw new Error(
      aiError
        ? `Não foi possível extrair campos da conversa: provedor de IA indisponível (${aiError}) e nenhum dado estruturado foi identificado no histórico.`
        : "Nenhum dado estruturado novo foi encontrado no histórico da conversa para preencher a ficha.",
    );
  }

  let applied = false;
  if (apply && resolvedLead?.id) {
    const curCustom =
      resolvedLead.custom_fields && typeof resolvedLead.custom_fields === "object"
        ? (resolvedLead.custom_fields as Record<string, any>)
        : {};
    const mergedNicheFields = {
      ...(curCustom.niche_fields && typeof curCustom.niche_fields === "object" ? curCustom.niche_fields : {}),
      ...Object.fromEntries(
        Object.entries(preview.nicheFields || {}).filter(([, val]) => val !== null && val !== undefined && val !== ""),
      ),
    };

    const pickValue = <T>(incoming: T | null | undefined, existing: T | null | undefined): T | undefined => {
      if (incoming === null || incoming === undefined || incoming === "") return undefined;
      if (!overwriteExisting && existing !== null && existing !== undefined && existing !== "") return undefined;
      return incoming;
    };

    const existingNotes = String(resolvedLead.notes || "").trim();
    const shouldAppendNotes =
      preview.notesSummary && !existingNotes.includes(preview.notesSummary.slice(0, 60));

    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
      last_contacted_at: new Date().toISOString(),
      custom_fields: {
        ...curCustom,
        niche_id: nicheId,
        niche_fields: mergedNicheFields,
        ...(Array.isArray(preview.flights) &&
        preview.flights.length > 0 &&
        (overwriteExisting || !Array.isArray(curCustom.quote_flights) || curCustom.quote_flights.length === 0)
          ? { quote_flights: preview.flights }
          : {}),
        ai_autofill_meta: {
          source: preview.source,
          used_ai: preview.usedAi,
          messages_analyzed: preview.messagesAnalyzed,
          extracted_fields: preview.extractedFieldKeys,
          updated_at: new Date().toISOString(),
          thread_id: resolvedThread.id,
        },
      },
    };

    const nextName = pickValue(preview.fullName, resolvedLead.full_name);
    if (nextName !== undefined) patch.full_name = nextName;
    const nextEmail = pickValue(preview.email, resolvedLead.email);
    if (nextEmail !== undefined) patch.email = nextEmail;
    const nextPhone = pickValue(preview.phone, resolvedLead.phone);
    if (nextPhone !== undefined) patch.phone = nextPhone;
    const nextTitle = pickValue(preview.title, resolvedLead.title);
    if (nextTitle !== undefined) patch.title = nextTitle;
    const nextDest = pickValue(preview.destination, resolvedLead.destination);
    if (nextDest !== undefined) {
      patch.destination = nextDest;
      patch.destination_of_interest = nextDest;
      const normalizedTags = normalizeDestinationTagList(undefined, String(nextDest));
      if (normalizedTags.length > 0) {
        patch.destination_tags = normalizedTags;
      }
    }
    const nextOrigin = pickValue(preview.originCity, resolvedLead.origin_city);
    if (nextOrigin !== undefined) {
      patch.origin_city = nextOrigin;
      patch.departure_city = nextOrigin;
    }
    const nextStart = pickValue(preview.travelStart, resolvedLead.travel_start);
    if (nextStart !== undefined) patch.travel_start = nextStart;
    const nextEnd = pickValue(preview.travelEnd, resolvedLead.travel_end);
    if (nextEnd !== undefined) patch.travel_end = nextEnd;
    const nextIntType = pickValue(preview.interestType, resolvedLead.interest_type);
    if (nextIntType !== undefined) patch.interest_type = nextIntType;
    const nextAdults = pickValue(preview.paxAdults, resolvedLead.pax_adults);
    if (nextAdults !== undefined) patch.pax_adults = nextAdults;
    const nextChildren = pickValue(preview.paxChildren, resolvedLead.pax_children);
    if (nextChildren !== undefined) patch.pax_children = nextChildren;
    const nextValue = pickValue(preview.estimatedValueCents, resolvedLead.estimated_value_cents);
    if (nextValue !== undefined) patch.estimated_value_cents = nextValue;
    if (shouldAppendNotes && preview.notesSummary && !looksLikeRawImportedTranscript(preview.notesSummary)) {
      patch.notes = existingNotes ? `${existingNotes}\n${preview.notesSummary}` : preview.notesSummary;
    }

    const { writeWithMissingColumnFallback } = await import("@/lib/supabase-schema-compat");
    const updateAttempt = await writeWithMissingColumnFallback(
      patch,
      (p) => db.from("leads_crm").update(p).eq("id", resolvedLead.id).eq("store_id", storeId),
    );
    const updateErr = updateAttempt.result.error;

    if (updateErr) {
      throw new Error(`Falha ao gravar dados extraídos na ficha do lead: ${updateErr.message}`);
    }
    applied = true;
  }

  return {
    preview,
    applied,
    leadId: resolvedLead?.id || null,
    threadId: resolvedThread.id,
  };
}
