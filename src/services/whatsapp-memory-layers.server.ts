/**
 * whatsapp-memory-layers.server.ts — Motor Canônico de Memória em 3 Camadas (Core Multinicho)
 *
 * Camada 1: Ficha Estruturada Viva (leads_crm.structured_dossier + customers_crm.structured_dossier)
 * Camada 2: Rolling Summary (~200 tokens) + Janela Curta (6-8 mensagens recentes)
 * Camada 3: RAG Seletivo (copilot_semantic_memory por store_id / lead_id, zero ruído de chat)
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { resolveUnifiedNicheId } from "@/lib/niches/niche-ssot";
import { executeUnifiedAiCall } from "@/services/api-orchestrator.functions";
import { searchStoreKnowledgeHybridServer } from "@/services/store-knowledge.server";

export const LeadStructuredDossierSchema = z.object({
  niche_id: z.string().nullable().optional(),
  demanda_principal: z.string().nullable().optional(),
  itens_ou_servico: z.array(z.string()).default([]),
  horario_ou_prazo: z.string().nullable().optional(),
  modalidade_atendimento: z.string().nullable().optional(),
  orcamento_estimado: z.string().nullable().optional(),
  forma_pagamento: z.string().nullable().optional(),
  demanda: z
    .object({
      origem: z.string().nullable().optional(),
      destinos: z.array(z.string()).default([]),
      data_ida: z.string().nullable().optional(),
      data_volta: z.string().nullable().optional(),
      flexibilidade: z.string().nullable().optional(),
      adultos: z.number().int().min(1).max(50).nullable().optional(),
      criancas_idades: z.array(z.number().int().min(0).max(17)).default([]),
      regime: z.string().nullable().optional(),
      categoria_nicho: z.string().nullable().optional(),
    })
    .default({ destinos: [], criancas_idades: [] }),
  orcamento: z
    .object({
      faixa_texto: z.string().nullable().optional(),
      teto_centavos: z.number().int().nonnegative().nullable().optional(),
      sensibilidade: z.enum(["economico", "custo_beneficio", "premium"]).nullable().optional(),
      forma_pagamento: z.string().nullable().optional(),
    })
    .default({}),
  limitacoes: z.array(z.string()).default([]),
  oportunidades: z.array(z.string()).default([]),
  comandos_detectados: z.array(z.string()).default([]),
  updated_at: z.string().optional(),
});

export type LeadStructuredDossier = z.infer<typeof LeadStructuredDossierSchema>;

export interface ExecutiveHandoffSummary {
  leadName: string;
  phone: string;
  nicheId: string;
  priority: "normal" | "high" | "urgent";
  targetDepartment: string;
  summaryReason: string;
  dossier: LeadStructuredDossier;
  sondagemPct: number;
  crmProposalStatus: "sent" | "draft" | "none";
  quotesConsulted: string[];
  recentHighlights: string[];
  recommendedNextAction: string;
  generatedAt: string;
}

const TRIVIAL_CHAT_REGEX = /^(oi|ol[aá]|bom dia|boa tarde|boa noite|ok|okay|blz|beleza|obrigad[oa]|valeu|tudo bem|sim|n[aã]o|\u{1F44D}|\u{1F64F})[!?. ]*$/iu;

export function isTrivialChatNoise(text: string): boolean {
  const clean = (text || "").trim();
  return clean.length < 4 || TRIVIAL_CHAT_REGEX.test(clean);
}

const SELECTIVE_RAG_INTENT_REGEX =
  /(pre[cç]o|valor|quanto|pacote|hotel|voo|passagem|destino|clima|visto|vacina|bagagem|anac|pol[ií]tica|cancelamento|reembolso|parcel|pix|contrato|garantia|entrega|frete|hor[aá]rio|endere[cç]o|servi[cç]o|produto|estoque|cat[aá]logo|proposta|or[cç]amento|documento|roteiro|seguro|transfer|viagem|excurs)/i;

/**
 * Portão seletivo de RAG (Camada 3): evita consultas semânticas custosas/ruidosas em
 * mensagens triviais ou conversacionais curtas sem demanda factual de domínio.
 */
export function shouldQuerySelectiveRag(text: string): boolean {
  const clean = String(text || "").trim();
  if (isTrivialChatNoise(clean)) return false;
  if (SELECTIVE_RAG_INTENT_REGEX.test(clean)) return true;
  // Permite perguntas substanciais (>= 5 palavras ou interrogação direta >= 18 chars)
  const wordCount = clean.split(/\s+/).filter(Boolean).length;
  return (clean.includes("?") && clean.length >= 18) || wordCount >= 6;
}

export function normalizeDossier(raw: unknown): LeadStructuredDossier {
  const parsed = LeadStructuredDossierSchema.safeParse(raw && typeof raw === "object" ? raw : {});
  if (parsed.success) return parsed.data;
  return {
    niche_id: null,
    demanda_principal: null,
    itens_ou_servico: [],
    horario_ou_prazo: null,
    modalidade_atendimento: null,
    orcamento_estimado: null,
    forma_pagamento: null,
    demanda: { destinos: [], criancas_idades: [] },
    orcamento: {},
    limitacoes: [],
    oportunidades: [],
    comandos_detectados: [],
  };
}

function mergeUniqueStrings(base: string[], incoming: string[]): string[] {
  const seen = new Map<string, string>();
  for (const item of [...base, ...incoming]) {
    const trimmed = String(item || "").trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) seen.set(key, trimmed);
  }
  return Array.from(seen.values()).slice(0, 16);
}

export function extractDossierDeterministically(
  text: string,
  existing?: LeadStructuredDossier | null,
  nicheId: string = "generic",
): { dossier: LeadStructuredDossier; changed: boolean } {
  const base = normalizeDossier(existing);
  const src = String(text || "").trim();
  if (!src) return { dossier: base, changed: false };

  const resolvedNiche = ["tourism", "turismo", "turis", "travel"].includes(nicheId.toLowerCase())
    ? "tourism"
    : resolveUnifiedNicheId(nicheId || base.niche_id || "generic");
  const isUntypedNiche = !nicheId || nicheId.toLowerCase() === "generic";
  const hasExplicitTravelSignals =
    /\b(viaj(?:ar|em)|saindo de|partindo de|embarque em|hotel|hospedagem|noites|di[aá]rias|passagem|a[eé]reo|pacote)\b/i.test(
      src,
    );
  const isTourism = resolvedNiche === "tourism" || (isUntypedNiche && hasExplicitTravelSignals);

  let changed = false;
  const next: LeadStructuredDossier = {
    niche_id: resolvedNiche,
    demanda_principal: base.demanda_principal ?? null,
    itens_ou_servico: [...(base.itens_ou_servico || [])],
    horario_ou_prazo: base.horario_ou_prazo ?? null,
    modalidade_atendimento: base.modalidade_atendimento ?? null,
    orcamento_estimado: base.orcamento_estimado ?? base.orcamento.faixa_texto ?? null,
    forma_pagamento: base.forma_pagamento ?? base.orcamento.forma_pagamento ?? null,
    demanda: {
      ...base.demanda,
      categoria_nicho: resolvedNiche,
      destinos: [...base.demanda.destinos],
      criancas_idades: [...base.demanda.criancas_idades],
    },
    orcamento: { ...base.orcamento },
    limitacoes: [...base.limitacoes],
    oportunidades: [...base.oportunidades],
    comandos_detectados: [...base.comandos_detectados],
    updated_at: base.updated_at,
  };

  // Universal: Demanda principal & Itens/Serviço
  const demandMatch = src.match(
    /(?:quero|preciso(?:\s+de)?|procuro|gostaria(?:\s+de)?|agendar|marcar|pedir|comprar|cotar)\s+([^.!?\n]{3,80})/i,
  );
  if (demandMatch?.[1]) {
    const candidate = demandMatch[1].trim();
    if (candidate && candidate !== next.demanda_principal) {
      next.demanda_principal = candidate;
      next.itens_ou_servico = mergeUniqueStrings(next.itens_ou_servico, [candidate]);
      changed = true;
    }
  }

  // Universal: Modalidade (entrega, retirada, presencial, online, convênio)
  const modalityMatch = src.match(
    /\b(entrega|delivery|retirada|retirar|balc[aã]o|presencial|online|teleconsulta|domic[ií]lio|visita)\b/i,
  );
  if (modalityMatch?.[1]) {
    const mod = modalityMatch[1].toLowerCase();
    if (mod !== next.modalidade_atendimento) {
      next.modalidade_atendimento = mod;
      changed = true;
    }
  }

  // Universal: Horário ou Prazo
  const scheduleMatch = src.match(
    /\b(hoje|amanh[aã]|segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|\d{1,2}h(?:\d{2})?|\d{1,2}:\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/i,
  );
  if (scheduleMatch?.[1] && !next.horario_ou_prazo) {
    next.horario_ou_prazo = scheduleMatch[1];
    changed = true;
  }

  if (isTourism) {
    // Origem ("saindo de X", "partindo de X", "de X para Y")
    const originMatch = src.match(/(?:saindo de|partindo de|embarque em|origem[:\s]+)\s*([A-ZÀ-Úa-zà-ú][A-ZÀ-Úa-zà-ú\s-]{2,32}?)(?=\s+(?:para|pra|em|no|na|dia|,|\.)|$)/i);
    if (originMatch?.[1]) {
      const candidate = originMatch[1].trim();
      if (candidate && candidate !== next.demanda.origem) {
        next.demanda.origem = candidate;
        changed = true;
      }
    }

    // Destino ("para X", "pra X", "destino X", "ir a X")
    const destMatch = src.match(/(?:para|pra|destino[:\s]+|visitar|conhecer|pacote\s+(?:para|de))\s+([A-ZÀ-Úa-zà-ú][A-ZÀ-Úa-zà-ú\s-]{2,36}?)(?=\s+(?:em|no|na|dia|com|por|para|,|\.|!|\?|$))/i);
    if (destMatch?.[1]) {
      const dest = destMatch[1].trim();
      const ignored = /^(mim|você|voce|nós|nos|eles|elas|hoje|amanhã|amanha|semana|mês|mes|ano|isso|ver|entrega|retirada)$/i;
      if (!ignored.test(dest)) {
        const merged = mergeUniqueStrings(next.demanda.destinos, [dest]);
        if (merged.length !== next.demanda.destinos.length) {
          next.demanda.destinos = merged;
          changed = true;
        }
      }
    }

    // Adultos
    const adultsMatch = src.match(/(\d{1,2})\s*(?:adultos?|pessoas?|passageiros?|pax)\b/i);
    if (adultsMatch?.[1]) {
      const count = Math.min(50, Math.max(1, Number(adultsMatch[1])));
      if (count !== next.demanda.adultos) {
        next.demanda.adultos = count;
        changed = true;
      }
    } else if (/\b(?:casal|eu e (?:minha|meu)|n[oó]s dois)\b/i.test(src) && !next.demanda.adultos) {
      next.demanda.adultos = 2;
      changed = true;
    } else if (/\b(?:sozinh[oa]|apenas eu|1 pessoa)\b/i.test(src) && !next.demanda.adultos) {
      next.demanda.adultos = 1;
      changed = true;
    }

    // Crianças + idades
    const childAgeMatches = Array.from(src.matchAll(/(\d{1,2})\s*anos?\b/gi))
      .map((m) => Number(m[1]))
      .filter((age) => age >= 0 && age <= 17);
    if (childAgeMatches.length > 0) {
      const prevSet = new Set(next.demanda.criancas_idades);
      for (const age of childAgeMatches) {
        if (!prevSet.has(age)) {
          next.demanda.criancas_idades.push(age);
          changed = true;
        }
      }
    }

    // Datas (dd/mm ou mês)
    const dateMatches = Array.from(src.matchAll(/\b(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/g)).map((m) => m[1]);
    if (dateMatches.length >= 1 && !next.demanda.data_ida) {
      next.demanda.data_ida = dateMatches[0];
      changed = true;
    }
    if (dateMatches.length >= 2 && !next.demanda.data_volta) {
      next.demanda.data_volta = dateMatches[1];
      changed = true;
    }
  }

  // Orçamento (evita confundir datas como "até 22/07" com valor monetário)
  const budgetMatch = src.match(/(?:(?:r\$|reais)\s*([\d.]+(?:,\d{1,2})?)|(?:or[cç]amento(?:\s+de)?|teto(?:\s+de)?|at[eé]\s+(?:r\$\s*)?)([\d.]{3,}(?:,\d{1,2})?)(?![/\d]))(?:\s*mil)?/i);
  const budgetRawNum = budgetMatch?.[1] || budgetMatch?.[2];
  if (budgetMatch && budgetRawNum) {
    const rawNum = budgetRawNum.replace(/\./g, "").replace(",", ".");
    let value = Number(rawNum);
    if (/mil\b/i.test(budgetMatch[0]) && value < 1000) value *= 1000;
    if (Number.isFinite(value) && value >= 50) {
      const cents = Math.round(value * 100);
      if (cents !== next.orcamento.teto_centavos) {
        next.orcamento.teto_centavos = cents;
        next.orcamento.faixa_texto = budgetMatch[0].trim();
        next.orcamento_estimado = budgetMatch[0].trim();
        changed = true;
      }
    }
  }

  // Limitações detectadas
  const detectedLimitations: string[] = [];
  if (/\b(cadeirante|mobilidade reduzida|idos[oa]|acessibilidade|andar térreo)\b/i.test(src)) {
    detectedLimitations.push("Necessita acessibilidade / mobilidade reduzida");
  }
  if (/\b(sem visto|n[aã]o tenho visto|passaporte vencido|sem passaporte)\b/i.test(src)) {
    detectedLimitations.push("Restrição documental (visto/passaporte)");
  }
  if (/\b(cel[ií]ac|intoler[aâ]ncia|vegetariano|vegano|alergia alimentar)\b/i.test(src)) {
    detectedLimitations.push("Restrição alimentar");
  }
  if (/\b(pet|cachorro|gato|animal de estima[cç][aã]o)\b/i.test(src)) {
    detectedLimitations.push("Viaja com pet");
  }
  if (/\b(medo de voar|n[aã]o gosta de avi[aã]o|sem voo|rodovi[aá]rio)\b/i.test(src)) {
    detectedLimitations.push("Preferência sem voo / medo de avião");
  }
  if (detectedLimitations.length > 0) {
    const merged = mergeUniqueStrings(next.limitacoes, detectedLimitations);
    if (merged.length !== next.limitacoes.length) {
      next.limitacoes = merged;
      changed = true;
    }
  }

  // Oportunidades detectadas
  const detectedOpportunities: string[] = [];
  if (/\b(lua de mel|casamento|bodas|anivers[aá]rio|pedido de casamento)\b/i.test(src)) {
    detectedOpportunities.push("Data comemorativa / alto potencial de experiência e upgrade");
  }
  if (/\b(seguro|transfer|passeio|ingresso|carro|aluguel de carro)\b/i.test(src)) {
    detectedOpportunities.push("Interesse explícito em serviços adicionais (upsell)");
  }
  if (/\b(grupo|fam[ií]lia toda|empresa|corporativo|excurs[aã]o)\b/i.test(src)) {
    detectedOpportunities.push("Potencial de grupo / múltiplas reservas");
  }
  if (detectedOpportunities.length > 0) {
    const merged = mergeUniqueStrings(next.oportunidades, detectedOpportunities);
    if (merged.length !== next.oportunidades.length) {
      next.oportunidades = merged;
      changed = true;
    }
  }

  // Comandos explícitos do cliente
  const detectedCommands: string[] = [];
  if (/\b(manda|envia|mandar|enviar)\s+(?:em\s+)?(?:pdf|imagem|foto|flyer|print)\b/i.test(src)) {
    detectedCommands.push("enviar_pdf_ou_imagem");
  }
  if (/\b(sem hotel|s[oó] passagem|apenas a[eé]reo)\b/i.test(src)) {
    detectedCommands.push("somente_aereo");
  }
  if (/\b(parcela|parcelamento|10x|12x|cart[aã]o|pix|boleto)\b/i.test(src)) {
    const payMatch = src.match(/\b(\d{1,2}x|pix|boleto|cart[aã]o)\b/i);
    if (payMatch?.[1]) {
      next.orcamento.forma_pagamento = payMatch[1].toUpperCase();
      next.forma_pagamento = payMatch[1].toUpperCase();
      detectedCommands.push(`pagamento_${payMatch[1].toLowerCase()}`);
    }
  }
  if (detectedCommands.length > 0) {
    const merged = mergeUniqueStrings(next.comandos_detectados, detectedCommands);
    if (merged.length !== next.comandos_detectados.length) {
      next.comandos_detectados = merged;
      changed = true;
    }
  }

  if (changed) {
    next.updated_at = new Date().toISOString();
  }
  return { dossier: next, changed };
}

export async function updateLeadStructuredDossierWithAi(params: {
  storeId: string;
  latestMessageText: string;
  existingDossier: LeadStructuredDossier;
  nicheId?: string;
}): Promise<LeadStructuredDossier> {
  const resolvedNiche = resolveUnifiedNicheId(params.nicheId || params.existingDossier?.niche_id || "generic");
  const isTourism = resolvedNiche === "tourism";
  const det = extractDossierDeterministically(params.latestMessageText, params.existingDossier, resolvedNiche);
  if (isTrivialChatNoise(params.latestMessageText)) {
    return det.dossier;
  }

  // Usa fast_json apenas quando a mensagem traz contexto substantivo (> 22 chars) e não foi resolvida deterministicamente
  if (det.changed || params.latestMessageText.trim().length < 22) {
    return det.dossier;
  }

  try {
    const systemPrompt = isTourism
      ? "Extraia somente fatos explicitamente declarados pelo cliente de turismo para atualizar a ficha JSON. Nunca invente dados. Retorne JSON com chaves opcionais: demanda_principal, itens_ou_servico[], horario_ou_prazo, modalidade_atendimento, orcamento_estimado, forma_pagamento, demanda{origem,destinos[],data_ida,data_volta,flexibilidade,adultos,criancas_idades[],regime}, orcamento{faixa_texto,teto_centavos,sensibilidade,forma_pagamento}, limitacoes[], oportunidades[], comandos_detectados[]."
      : `Extraia somente fatos explicitamente declarados pelo cliente (nicho: ${resolvedNiche}) para atualizar a ficha JSON comercial. Nunca invente dados nem campos de viagem. Retorne JSON com chaves opcionais: demanda_principal, itens_ou_servico[], horario_ou_prazo, modalidade_atendimento, orcamento_estimado, forma_pagamento, orcamento{faixa_texto,teto_centavos,sensibilidade,forma_pagamento}, limitacoes[], oportunidades[], comandos_detectados[].`;

    const aiRes = await executeUnifiedAiCall({
      storeId: params.storeId,
      feature: "whatsapp_dossier_extractor",
      preferredProvider: "groq",
      responseFormat: "json_object",
      temperature: 0.1,
      maxTokens: 350,
      systemPrompt,
      userPrompt: `Ficha atual:\n${JSON.stringify(det.dossier)}\n\nNova mensagem:\n${params.latestMessageText}`,
    });

    const rawText = String((aiRes as any)?.content ?? (aiRes as any)?.text ?? "")
      .replace(/^```json\s*/i, "")
      .replace(/```$/i, "")
      .trim();
    const parsed = JSON.parse(rawText || "{}") as Record<string, any>;
    const merged = normalizeDossier({
      niche_id: resolvedNiche,
      demanda_principal: parsed?.demanda_principal || det.dossier.demanda_principal || null,
      itens_ou_servico: mergeUniqueStrings(
        det.dossier.itens_ou_servico || [],
        Array.isArray(parsed?.itens_ou_servico) ? parsed.itens_ou_servico : [],
      ),
      horario_ou_prazo: parsed?.horario_ou_prazo || det.dossier.horario_ou_prazo || null,
      modalidade_atendimento: parsed?.modalidade_atendimento || det.dossier.modalidade_atendimento || null,
      orcamento_estimado:
        parsed?.orcamento_estimado ||
        parsed?.orcamento?.faixa_texto ||
        det.dossier.orcamento_estimado ||
        det.dossier.orcamento.faixa_texto ||
        null,
      forma_pagamento:
        parsed?.forma_pagamento ||
        parsed?.orcamento?.forma_pagamento ||
        det.dossier.forma_pagamento ||
        det.dossier.orcamento.forma_pagamento ||
        null,
      demanda: {
        origem: isTourism ? parsed?.demanda?.origem || det.dossier.demanda.origem || null : null,
        destinos: isTourism
          ? mergeUniqueStrings(
              det.dossier.demanda.destinos,
              Array.isArray(parsed?.demanda?.destinos) ? parsed.demanda.destinos : [],
            )
          : [],
        data_ida: isTourism ? parsed?.demanda?.data_ida || det.dossier.demanda.data_ida || null : null,
        data_volta: isTourism ? parsed?.demanda?.data_volta || det.dossier.demanda.data_volta || null : null,
        flexibilidade: parsed?.demanda?.flexibilidade || det.dossier.demanda.flexibilidade || null,
        adultos: isTourism
          ? typeof parsed?.demanda?.adultos === "number" && parsed.demanda.adultos >= 1
            ? Math.min(50, Math.round(parsed.demanda.adultos))
            : det.dossier.demanda.adultos ?? null
          : null,
        criancas_idades: isTourism
          ? Array.isArray(parsed?.demanda?.criancas_idades) && parsed.demanda.criancas_idades.length > 0
            ? parsed.demanda.criancas_idades.filter((n: unknown) => typeof n === "number" && n >= 0 && n <= 17)
            : det.dossier.demanda.criancas_idades
          : [],
        regime: isTourism ? parsed?.demanda?.regime || det.dossier.demanda.regime || null : null,
        categoria_nicho: resolvedNiche,
      },
      orcamento: {
        faixa_texto:
          parsed?.orcamento?.faixa_texto ||
          parsed?.orcamento_estimado ||
          det.dossier.orcamento.faixa_texto ||
          null,
        teto_centavos:
          typeof parsed?.orcamento?.teto_centavos === "number" && parsed.orcamento.teto_centavos >= 0
            ? Math.round(parsed.orcamento.teto_centavos)
            : det.dossier.orcamento.teto_centavos ?? null,
        sensibilidade: parsed?.orcamento?.sensibilidade || det.dossier.orcamento.sensibilidade || null,
        forma_pagamento:
          parsed?.orcamento?.forma_pagamento ||
          parsed?.forma_pagamento ||
          det.dossier.orcamento.forma_pagamento ||
          null,
      },
      limitacoes: mergeUniqueStrings(
        det.dossier.limitacoes,
        Array.isArray(parsed?.limitacoes) ? parsed.limitacoes : [],
      ),
      oportunidades: mergeUniqueStrings(
        det.dossier.oportunidades,
        Array.isArray(parsed?.oportunidades) ? parsed.oportunidades : [],
      ),
      comandos_detectados: mergeUniqueStrings(
        det.dossier.comandos_detectados,
        Array.isArray(parsed?.comandos_detectados) ? parsed.comandos_detectados : [],
      ),
      updated_at: new Date().toISOString(),
    });
    return merged;
  } catch {
    return det.dossier;
  }
}

export async function loadAndCompactThreeLayerMemory(params: {
  db: SupabaseClient;
  storeId: string;
  threadId: string;
  leadId?: string | null;
  customerId?: string | null;
  nicheId?: string;
  latestMessageText: string;
  existingDossier?: unknown;
  existingRollingSummary?: string | null;
}): Promise<{
  dossier: LeadStructuredDossier;
  rollingSummary: string;
  recentWindow: Array<{ message: string; is_staff_reply: boolean; created_at: string }>;
  ragSnippets: string[];
}> {
  const { db, storeId, threadId, leadId, customerId, latestMessageText } = params;
  const resolvedNiche = resolveUnifiedNicheId(params.nicheId || "generic");

  // Camada 2: Busca até 24 mensagens, mantém últimas 8 na janela viva e comprime excedente
  const { data: msgsDesc } = await db
    .from("chat_messages")
    .select("message, is_staff_reply, created_at")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: false })
    .limit(24);

  const orderedMsgs = ((msgsDesc || []) as Array<{ message: string; is_staff_reply: boolean; created_at: string }>)
    .filter((m) => typeof m.message === "string" && m.message.trim().length > 0)
    .reverse();

  const recentWindow = orderedMsgs.slice(-8);
  const olderMsgs = orderedMsgs.slice(0, Math.max(0, orderedMsgs.length - 8));

  let rollingSummary = (params.existingRollingSummary || "").trim();
  const staffLabel = resolvedNiche === "tourism" ? "Agência" : "Equipe";
  if (olderMsgs.length >= 4) {
    const compactedLines = olderMsgs
      .filter((m) => !isTrivialChatNoise(m.message))
      .slice(-10)
      .map((m) => `${m.is_staff_reply ? staffLabel : "Cliente"}: ${m.message.trim().slice(0, 110)}`);
    if (compactedLines.length > 0) {
      const compactBlock = compactedLines.join(" | ").slice(0, 750);
      rollingSummary = rollingSummary
        ? `${rollingSummary.slice(0, 350)} || Recentes: ${compactBlock}`.slice(0, 1100)
        : compactBlock;
    }
  }

  // Camada 1: Atualiza Ficha Estruturada Viva
  const baseDossier = normalizeDossier(params.existingDossier);
  const dossier = await updateLeadStructuredDossierWithAi({
    storeId,
    latestMessageText,
    existingDossier: baseDossier,
    nicheId: resolvedNiche,
  });

  // Persiste Camada 1 + Camada 2 em leads_crm e customers_crm (sem erro silencioso)
  const nowIso = new Date().toISOString();
  if (leadId) {
    const { error: leadErr } = await db
      .from("leads_crm")
      .update({
        structured_dossier: dossier,
        rolling_summary: rollingSummary,
        rolling_summary_updated_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", leadId)
      .eq("store_id", storeId);
    if (leadErr) {
      console.warn("[whatsapp-memory-layers] Falha ao persistir dossier em leads_crm:", leadErr.message);
    }
  }

  if (customerId) {
    const { error: custErr } = await db
      .from("customers_crm")
      .update({
        structured_dossier: dossier,
        rolling_summary: rollingSummary,
        rolling_summary_updated_at: nowIso,
      })
      .eq("id", customerId)
      .eq("store_id", storeId);
    if (custErr) {
      console.warn("[whatsapp-memory-layers] Falha ao espelhar dossier em customers_crm:", custErr.message);
    }
  }

  // Camada 3: RAG Seletivo por (store_id, thread_id / lead_id) com portão de intenção
  const ragSnippets = !shouldQuerySelectiveRag(latestMessageText)
    ? []
    : await searchSelectiveStoreRagMemory(db, {
        storeId,
        threadId,
        leadId: leadId || undefined,
        queryText: latestMessageText,
        limit: 4,
      });

  return {
    dossier,
    rollingSummary,
    recentWindow,
    ragSnippets,
  };
}

export async function searchSelectiveStoreRagMemory(
  db: SupabaseClient,
  params: {
    storeId: string;
    threadId?: string;
    leadId?: string;
    queryText: string;
    limit?: number;
  },
): Promise<string[]> {
  if (isTrivialChatNoise(params.queryText)) return [];
  const maxTotal = params.limit ?? 4;

  // 1. Consulta prioritária à Biblioteca RAG Oficial (store_knowledge_documents / store_knowledge_chunks)
  const officialHits = await searchStoreKnowledgeHybridServer(db, {
    storeId: params.storeId,
    queryText: params.queryText,
    matchCount: Math.max(2, Math.ceil(maxTotal / 2)),
  }).catch(() => []);

  const officialSnippets = officialHits.map(
    (h) => `[RAG/${h.source_type}: ${h.document_title}] ${h.content.slice(0, 320)}`,
  );

  const tokens = params.queryText
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3);

  if (tokens.length === 0) return officialSnippets.slice(0, maxTotal);

  const { data: rows, error } = await db
    .from("copilot_semantic_memory")
    .select("content, memory_domain, lead_id, thread_id, metadata")
    .eq("store_id", params.storeId)
    .in("memory_domain", ["catalog", "policy", "destination", "trip_history", "ocr_quote"])
    .order("created_at", { ascending: false })
    .limit(40);

  if (error || !rows || rows.length === 0) return officialSnippets.slice(0, maxTotal);

  const scored = (rows as Array<{ content: string; memory_domain: string; lead_id?: string | null; thread_id?: string | null }>)
    .filter((row) => {
      // Isolamento estrito de conversa: ocr_quote e trip_history nunca vazam entre threads/leads diferentes
      if (row.memory_domain === "ocr_quote" || row.memory_domain === "trip_history") {
        const sameThread = Boolean(params.threadId && row.thread_id === params.threadId);
        const sameLead = Boolean(params.leadId && row.lead_id === params.leadId);
        if (!sameThread && !sameLead) return false;
      }
      return true;
    })
    .map((row) => {
      const lower = (row.content || "").toLowerCase();
      let score = 0;
      for (const t of tokens) {
        if (lower.includes(t)) score += 1;
      }
      if (params.leadId && row.lead_id === params.leadId) score += 1.5;
      return { row, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxTotal);

  const semanticSnippets = scored.map((s) => `[${s.row.memory_domain}] ${s.row.content.slice(0, 260)}`);
  return Array.from(new Set([...officialSnippets, ...semanticSnippets])).slice(0, maxTotal);
}

export async function upsertSelectiveStoreRagChunk(
  db: SupabaseClient,
  params: {
    storeId: string;
    leadId?: string | null;
    threadId?: string | null;
    memoryDomain: "catalog" | "policy" | "destination" | "trip_history" | "ocr_quote";
    content: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  const clean = (params.content || "").trim();
  if (!clean || isTrivialChatNoise(clean)) return;

  const { error } = await db.from("copilot_semantic_memory").insert({
    store_id: params.storeId,
    lead_id: params.leadId || null,
    thread_id: params.threadId || null,
    memory_domain: params.memoryDomain,
    content: clean.slice(0, 2000),
    metadata: params.metadata || {},
  });
  if (error) {
    console.warn("[whatsapp-memory-layers] Falha ao gravar chunk RAG seletivo:", error.message);
  }
}

export function buildExecutiveHandoffSummary(params: {
  leadName: string;
  phone: string;
  nicheId: string;
  priority: "normal" | "high" | "urgent";
  targetDepartment: string;
  summaryReason: string;
  dossier: LeadStructuredDossier;
  sondagemPct: number;
  crmProposalStatus: "sent" | "draft" | "none";
  quotesConsulted: string[];
  recentHighlights: string[];
}): ExecutiveHandoffSummary {
  const resolvedNiche = resolveUnifiedNicheId(params.nicheId || params.dossier.niche_id || "generic");
  const isTourism = resolvedNiche === "tourism";
  const missingInfo: string[] = [];
  if (isTourism) {
    if (!params.dossier.demanda.destinos.length) missingInfo.push("destino");
    if (!params.dossier.demanda.data_ida) missingInfo.push("datas");
    if (!params.dossier.demanda.adultos) missingInfo.push("passageiros");
  } else {
    if (!params.dossier.demanda_principal && !(params.dossier.itens_ou_servico || []).length) {
      missingInfo.push("demanda principal");
    }
    if (!params.dossier.horario_ou_prazo && !params.dossier.modalidade_atendimento) {
      missingInfo.push("prazo ou modalidade");
    }
  }

  const recommendedNextAction =
    params.priority === "urgent"
      ? "Assumir atendimento imediato (prioridade crítica / emergência)."
      : params.crmProposalStatus === "none" && params.quotesConsulted.length > 0
        ? "Validar condições consultadas e enviar proposta formal ao cliente."
        : missingInfo.length > 0
          ? `Confirmar ${missingInfo.join(", ")} com o cliente e avançar atendimento.`
          : "Conduzir fechamento comercial, contrato ou link de pagamento.";

  return {
    leadName: params.leadName || "Cliente",
    phone: params.phone,
    nicheId: params.nicheId,
    priority: params.priority,
    targetDepartment: params.targetDepartment,
    summaryReason: params.summaryReason,
    dossier: params.dossier,
    sondagemPct: params.sondagemPct,
    crmProposalStatus: params.crmProposalStatus,
    quotesConsulted: params.quotesConsulted.slice(0, 6),
    recentHighlights: params.recentHighlights.slice(-4),
    recommendedNextAction,
    generatedAt: new Date().toISOString(),
  };
}
