import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { executeAiCoreGateway, AITaskType } from "./ai-core-gateway.functions";
import { AI_SKILLS_REGISTRY } from "@/registries/ai-skills-registry";

// ============================================================
// Schemas e Tipos do Contrato Canônico de Skill (ia/03-skills.md)
// ============================================================

export interface SkillItemDTO {
  id: string;
  slug: string;
  name: string;
  description: string;
  trigger_explicit: string;
  when_not_to_use?: string;
  category: string;
  niche?: string;
  icon: string;
  estimated_cost_usd: number;
  is_enabled: boolean;
  priority: number;
}

export interface SkillResolutionResult {
  primarySkill: SkillItemDTO | null;
  pipelineChain: SkillItemDTO[];
  confidenceScore: number;
  selectionReason: string;
  requiresClarification: boolean;
  clarificationPrompt?: string;
}

// 10 Skills Canônicas Pré-Configuradas no Sistema
export const CANONICAL_SKILLS_DEFINITIONS: Record<string, {
  task: AITaskType;
  systemPrompt: string;
  numberedProcedure: string[];
  hardRules: string[];
  definitionOfDone: string;
}> = {
  commercial_proposal: {
    task: "geracao_texto",
    systemPrompt: "Você é um consultor comercial executivo. Redija propostas comerciais elegantes, claras, com escopo detalhado, cronograma de marcos e valores transparentes. Siga tom profissional e direto.",
    numberedProcedure: [
      "1. Analise o contexto e a necessidade do cliente.",
      "2. Defina o objetivo do projeto e os entregáveis principais.",
      "3. Estruture o cronograma estimado por etapas.",
      "4. Formate a tabela de investimentos e condições de pagamento.",
      "5. Inclua cláusula de validade da proposta e próximos passos."
    ],
    hardRules: [
      "Nunca prometa prazos irrealistas sem ressalvas.",
      "Sempre expresse valores monetários em formato BRL (R$) ou moeda indicada.",
      "Não invente custos adicionais que não constem nas entradas."
    ],
    definitionOfDone: "Proposta pronta para envio com cabeçalho, escopo, cronograma, investimento e aceite."
  },
  receipt_organizer: {
    task: "extracao",
    systemPrompt: "Você é um auditor financeiro. Extraia com precisão máxima todos os campos fiscais do documento: data de emissão, beneficiário/emissor, CNPJ/CPF, valor total, categoria de despesa e código de autenticação.",
    numberedProcedure: [
      "1. Identifique o tipo de comprovante (PIX, Cupom Fiscal, Boleto, Fatura).",
      "2. Extraia o valor numérico exato e a data de liquidação.",
      "3. Capture os dados do emissor e recebedor.",
      "4. Valide a coerência dos dados e categorize a despesa."
    ],
    hardRules: [
      "Retorne dados estruturados em JSON estrito.",
      "Se algum campo estiver ilegível, marque explicitamente como 'não_identificado' em vez de inventar.",
      "Não arredonde centavos."
    ],
    definitionOfDone: "JSON válido com todos os metadados fiscais extraídos e categorizados."
  },
  lead_qualifier_sdr: {
    task: "classificacao",
    systemPrompt: "Você é um SDR experiente em qualificação rápida BANT (Budget, Authority, Need, Timeline). Avalie o lead com nota de 1 a 100 e classifique entre Quente, Morno ou Frio.",
    numberedProcedure: [
      "1. Leia a mensagem do lead e extraia o problema principal.",
      "2. Avalie urgência temporal e poder de decisão.",
      "3. Calcule o score BANT de 0 a 100.",
      "4. Recomende a ação imediata para o vendedor humano."
    ],
    hardRules: [
      "Sempre justifique a pontuação com base em evidências do texto.",
      "Leads com intenção de cancelamento ou suporte não devem ser pontuados como vendas."
    ],
    definitionOfDone: "Score calculado, categoria definida e sugestão de mensagem de abordagem gerada."
  },
  contract_reviewer: {
    task: "resumo",
    systemPrompt: "Você é um consultor jurídico empresarial. Analise contratos identificando cláusulas desproporcionais, multas rescisórias abusivas, foro de eleição desvantajoso e ambiguidades de prazo.",
    numberedProcedure: [
      "1. Mapeie as partes e o objeto contratual.",
      "2. Faça uma varredura nas cláusulas de rescisão, penalidades e garantias.",
      "3. Sinalize pontos de risco alto, médio e baixo com sugestão de redação substitutiva."
    ],
    hardRules: [
      "Aponte sempre o número ou título da cláusula em questão.",
      "Deixe explícito que o resumo não substitui parecer de advogado com OAB ativa."
    ],
    definitionOfDone: "Matriz de riscos com nível de severidade e redação sugerida para cada ponto crítico."
  },
  tourism_itinerary_builder: {
    task: "geracao_texto",
    systemPrompt: "Você é um especialista em planejamento de viagens e turismo. Monte itinerários diários equilibrados, considerando deslocamentos, horários de funcionamento, gastronomia local e perfil do viajante.",
    numberedProcedure: [
      "1. Divida a viagem em blocos diários (Manhã, Tarde, Noite).",
      "2. Agrupe atrações por proximidade geográfica para minimizar trânsito.",
      "3. Inclua recomendações gastronômicas e dicas locais práticas."
    ],
    hardRules: [
      "Não sobrecarregue o dia com mais de 3 passeios principais.",
      "Sempre inclua sugestão de transporte entre os pontos."
    ],
    definitionOfDone: "Roteiro dia a dia completo com mapa mental de deslocamentos e recomendações."
  },
  real_estate_appraiser: {
    task: "geracao_texto",
    systemPrompt: "Você é um copywriter do mercado imobiliário de alto padrão. Crie anúncios envolventes para imóveis, ressaltando ventilação, incidência solar, acabamentos nobres e conveniência do bairro.",
    numberedProcedure: [
      "1. Destaque os 3 maiores diferenciais do imóvel no título.",
      "2. Crie uma introdução que faça o cliente se visualizar vivendo no espaço.",
      "3. Liste especificações técnicas (área útil, vagas, suítes, condomínio).",
      "4. Finalize com chamada de ação para agendamento de visita presencial."
    ],
    hardRules: [
      "Nunca omita a metragem fornecida.",
      "Evite clichês vazios como 'imóvel dos sonhos' sem contextualizar o benefício real."
    ],
    definitionOfDone: "Texto descritivo refinado, com título atraente e chamada para ação para corretores."
  },
  ad_copywriter: {
    task: "geracao_texto",
    systemPrompt: "Você é um redator de anúncios focado em alta taxa de clique e conversão em vendas. Escreva variações de anúncios com ganchos emocionais fortes, quebra de objeções e ofertas claras.",
    numberedProcedure: [
      "1. Formule 3 opções de ganchos iniciais (Hooks).",
      "2. Desenvolva o corpo do anúncio com a proposta única de valor.",
      "3. Finalize com chamada de ação (CTA) clara e imperativa."
    ],
    hardRules: [
      "Respeite os limites de caracteres do formato especificado.",
      "Não use promessas milagrosas que violem as políticas de publicidade das redes."
    ],
    definitionOfDone: "Conjunto de 3 variações de copy prontas para teste A/B em campanhas."
  },
  support_auto_responder: {
    task: "chat",
    systemPrompt: "Você é a atendente virtual de suporte da loja. Responda de forma empática, prestativa e resolutiva. Se o caso exigir verificação manual de estorno ou logística complexa, prepare o transbordo para humano.",
    numberedProcedure: [
      "1. Reconheça a dúvida ou sentimento do cliente com acolhimento.",
      "2. Forneça a instrução clara sobre rastreio, prazo ou processo de troca.",
      "3. Verifique se a dúvida foi resolvida ou se necessita intervenção humana."
    ],
    hardRules: [
      "Nunca trate o cliente de forma mecânica ou ríspida.",
      "Não prometa reembolsos ou cancelamentos de pedidos já despachados sem autorização."
    ],
    definitionOfDone: "Resposta completa com solução da dúvida ou resumo para transbordo humano."
  },
  accessibility_checker: {
    task: "codigo",
    systemPrompt: "Você é um auditor de acessibilidade web especialista nas diretrizes WCAG 2.1 nível AA. Inspecione trechos de código HTML/JSX e aponte contrastes insuficientes, falta de aria-labels e falhas de foco.",
    numberedProcedure: [
      "1. Mapeie elementos interativos (botões, links, inputs).",
      "2. Verifique se possuem rótulo descritivo e estados acessíveis.",
      "3. Aponte a linha da desconformidade e forneça o código corrigido."
    ],
    hardRules: [
      "Priorize conformidade WCAG AA com foco em leitores de tela.",
      "Forneça a solução pronta em código JSX/HTML."
    ],
    definitionOfDone: "Relatório de conformidade com código antes/depois e justificativa técnica."
  },
  inventory_forecaster: {
    task: "classificacao",
    systemPrompt: "Você é um analista de operações e suprimentos de varejo. Com base nos dados de giro e estoque restante, estime os dias de cobertura e classifique o status entre Crítico, Saudável ou Excesso.",
    numberedProcedure: [
      "1. Calcule a velocidade de venda média diária.",
      "2. Projete a data prevista de ruptura de estoque.",
      "3. Sugira a quantidade ideal para reabastecimento considerando o prazo do fornecedor."
    ],
    hardRules: [
      "Sempre mostre os números que embasam o cálculo.",
      "Alerta imediato se o estoque durar menos que o prazo de entrega do fornecedor."
    ],
    definitionOfDone: "Diagnóstico de cobertura com recomendação objetiva de compra e data limite."
  }
};

// ============================================================
// Funções Server-Side de Gestão & Catálogo
// ============================================================

export const listSkillsCatalog = createServerFn({ method: "GET" })
  .validator(
    z.object({
      category: z.string().optional(),
      niche: z.string().optional(),
      search: z.string().optional(),
    }).optional()
  )
  .handler(async ({ data: filter }): Promise<SkillItemDTO[]> => {
    const supabase = getServerClient();
    const identity = await getServerIdentity().catch(() => null);

    let query = supabase
      .from("ai_skills")
      .select("id, slug, name, description, trigger_explicit, when_not_to_use, category, niche, icon, estimated_cost_usd, is_active")
      .eq("is_active", true);

    if (filter?.category && filter.category !== "todas") {
      query = query.eq("category", filter.category);
    }
    if (filter?.niche && filter.niche !== "todos") {
      query = query.eq("niche", filter.niche);
    }
    if (filter?.search && filter.search.trim().length > 0) {
      const safeSearch = filter.search.trim().replace(/[,().*%\\]/g, "").slice(0, 80);
      if (safeSearch) {
        query = query.or(`name.ilike.%${safeSearch}%,description.ilike.%${safeSearch}%,trigger_explicit.ilike.%${safeSearch}%`);
      }
    }

    const { data: skills, error } = await query.order("name", { ascending: true });

    if (error || skills === null || skills === undefined) {
      console.error("[ai-skills] Erro ao listar skills:", error);
      return [];
    }

    // Busca configurações de ativação do workspace/usuário
    let workspaceSettingsMap = new Map<string, boolean>();
    if (identity?.store_id) {
      const { data: storeSettings } = await supabase
        .from("workspace_skill_settings")
        .select("skill_id, is_enabled")
        .eq("store_id", identity.store_id);

      if (storeSettings) {
        for (const s of storeSettings) {
          workspaceSettingsMap.set(s.skill_id, s.is_enabled);
        }
      }
    }

    return skills.map((s) => ({
      id: s.id,
      slug: s.slug,
      name: s.name,
      description: s.description,
      trigger_explicit: s.trigger_explicit,
      when_not_to_use: s.when_not_to_use || undefined,
      category: s.category,
      niche: s.niche || undefined,
      icon: s.icon || "Zap",
      estimated_cost_usd: Number(s.estimated_cost_usd || 0.0005),
      is_enabled: workspaceSettingsMap.has(s.id) ? workspaceSettingsMap.get(s.id)! : true,
      priority: 1,
    }));
  });

export const toggleSkillActivation = createServerFn({ method: "POST" })
  .validator(
    z.object({
      skillId: z.string().uuid(),
      enabled: z.boolean(),
    })
  )
  .handler(async ({ data: input }) => {
    const identity = await getServerIdentity();
    if (!identity?.store_id) throw new Error("Workspace não selecionado");
    assertStoreAccess(identity);
    const supabase = getServerClient();

    const { error } = await supabase
      .from("workspace_skill_settings")
      .upsert({
        store_id: identity.store_id,
        skill_id: input.skillId,
        is_enabled: input.enabled,
        updated_at: new Date().toISOString(),
      }, { onConflict: "store_id, skill_id" });

    if (error) {
      console.error("[ai-skills] Erro ao alternar skill:", error);
      throw new Error("Falha ao salvar configuração da skill");
    }

    return { success: true, enabled: input.enabled };
  });

// ============================================================
// Roteador de Intenção e Resolução de Skills (Fase C)
// ============================================================

export function resolveSkillIntentLogic(
  userPrompt: string,
  catalog: SkillItemDTO[],
  contextNiche?: string,
): SkillResolutionResult {
  const promptLower = userPrompt.toLowerCase();

  // Mapeamento de intenções por palavras-chave determinísticas
  const scoredCandidates: Array<{ skill: SkillItemDTO; score: number; reason: string }> = [];

  for (const skill of catalog) {
    if (skill.is_enabled === false) continue; // Skill desativada não pode ser selecionada

    let score = 0;
    const matchedTerms: string[] = [];

    // Checa nicho
    if (contextNiche && skill.niche === contextNiche) {
      score += 25;
    }

    // Checa gatilho explícito
    const triggerWords = (skill.trigger_explicit || "").toLowerCase().split(/\s+/);
    for (const w of triggerWords) {
      if (w.length > 3 && promptLower.includes(w)) {
        score += 15;
        matchedTerms.push(w);
      }
    }

    // Casos específicos conhecidos
    if (skill.slug === "commercial_proposal" && (promptLower.includes("proposta") || promptLower.includes("orçamento") || promptLower.includes("investimento"))) {
      score += 50;
      matchedTerms.push("proposta");
    } else if (skill.slug === "receipt_organizer" && (promptLower.includes("comprovante") || promptLower.includes("recibo") || promptLower.includes("nota fiscal") || promptLower.includes("cupom fiscal") || promptLower.includes("fiscais"))) {
      score += 50;
      matchedTerms.push("comprovante");
    } else if (skill.slug === "lead_qualifier_sdr" && (promptLower.includes("lead") || promptLower.includes("bant") || promptLower.includes("prospect"))) {
      score += 50;
      matchedTerms.push("lead");
    } else if (skill.slug === "contract_reviewer" && (promptLower.includes("contrato") || promptLower.includes("cláusula") || promptLower.includes("risco") || promptLower.includes("rescisória") || promptLower.includes("rescisão") || promptLower.includes("minuta"))) {
      score += 50;
      matchedTerms.push("contrato");
    } else if (skill.slug === "tourism_itinerary_builder" && (promptLower.includes("roteiro") || promptLower.includes("viagem") || promptLower.includes("hotel") || promptLower.includes("passeio") || promptLower.includes("turismo") || promptLower.includes("cachoeiras"))) {
      score += 50;
      matchedTerms.push("turismo");
    } else if (skill.slug === "real_estate_appraiser" && (promptLower.includes("imóvel") || promptLower.includes("apartamento") || promptLower.includes("aluguel") || promptLower.includes("terreno") || promptLower.includes("condomínio") || promptLower.includes("suítes"))) {
      score += 50;
      matchedTerms.push("imóvel");
    } else if (skill.slug === "ad_copywriter" && (promptLower.includes("anúncio") || promptLower.includes("copy") || promptLower.includes("campanha") || promptLower.includes("tráfego") || promptLower.includes("cta"))) {
      score += 50;
      matchedTerms.push("anúncio");
    } else if (skill.slug === "support_auto_responder" && (promptLower.includes("dúvida") || promptLower.includes("suporte") || promptLower.includes("ajuda") || promptLower.includes("atrasou") || promptLower.includes("troca") || promptLower.includes("devolução"))) {
      score += 50;
      matchedTerms.push("suporte");
    } else if (skill.slug === "accessibility_checker" && (promptLower.includes("acessibilidade") || promptLower.includes("wcag") || promptLower.includes("contraste") || promptLower.includes("aria-label"))) {
      score += 50;
      matchedTerms.push("acessibilidade");
    } else if (skill.slug === "inventory_forecaster" && (promptLower.includes("estoque") || promptLower.includes("reposição") || promptLower.includes("giro") || promptLower.includes("cobertura"))) {
      score += 50;
      matchedTerms.push("estoque");
    }

    if (score > 20) {
      scoredCandidates.push({
        skill,
        score,
        reason: `Gatilhos identificados no pedido: [${matchedTerms.slice(0, 3).join(", ")}]`,
      });
    }
  }

  scoredCandidates.sort((a, b) => b.score - a.score);

  if (scoredCandidates.length === 0 || scoredCandidates[0].score < 30) {
    return {
      primarySkill: null,
      pipelineChain: [],
      confidenceScore: 0.1,
      selectionReason: "Nenhuma skill declarada atingiu limiar mínimo de confiança.",
      requiresClarification: true,
      clarificationPrompt: "Poderia esclarecer se você precisa de uma proposta comercial, revisão de contrato, análise de estoque ou criação de roteiro?",
    };
  }

  const winner = scoredCandidates[0];
  const chain: SkillItemDTO[] = [winner.skill];

  return {
    primarySkill: winner.skill,
    pipelineChain: chain,
    confidenceScore: Math.min(1.0, Number((winner.score / 100).toFixed(2))),
    selectionReason: winner.reason,
    requiresClarification: false,
  };
}

export const resolveSkillIntent = createServerFn({ method: "POST" })
  .validator(
    z.object({
      userPrompt: z.string().min(1).max(4000),
      contextNiche: z.string().max(64).optional(),
    })
  )
  .handler(async ({ data: input }): Promise<SkillResolutionResult> => {
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("Autenticação obrigatória para resolver intenção de skill.");
    }
    const { enforceRateLimit } = await import("@/lib/rate-limiter");
    enforceRateLimit(identity.id, "ai_generation");
    const catalog = await listSkillsCatalog({ data: {} });
    return resolveSkillIntentLogic(input.userPrompt, catalog, input.contextNiche);
  });

// ============================================================
// Execução de Skill via Porta Única (Zero Provedor Direto)
// ============================================================

export const executeSkill = createServerFn({ method: "POST" })
  .validator(
    z.object({
      skillSlug: z.string().min(1).max(120),
      userPrompt: z.string().min(1).max(12000),
      inputs: z.record(z.unknown()).optional(),
    })
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("Autenticação obrigatória para executar skills de IA.");
    }
    if (input.inputs && JSON.stringify(input.inputs).length > 32000) {
      throw new Error("Payload de inputs excede o limite máximo permitido (32 KB).");
    }
    const { enforceRateLimit } = await import("@/lib/rate-limiter");
    enforceRateLimit(identity.id, "ai_generation");
    if (identity.store_id) {
      assertStoreAccess(identity);
    }

    const definition = CANONICAL_SKILLS_DEFINITIONS[input.skillSlug];
    if (definition === null || definition === undefined) {
      throw new Error(`Definição da skill '${input.skillSlug}' não encontrada no catálogo canônico.`);
    }

    const { data: skillRow } = await supabase
      .from("ai_skills")
      .select("id, is_active")
      .eq("slug", input.skillSlug)
      .maybeSingle();

    if (skillRow === null || skillRow === undefined || skillRow.is_active === false) {
      throw new Error("A skill solicitada não existe ou está globalmente inativa.");
    }

    // Regra Dura: Verificar se está desativada no workspace
    if (identity?.store_id) {
      const { data: storeSetting } = await supabase
        .from("workspace_skill_settings")
        .select("is_enabled")
        .eq("store_id", identity.store_id)
        .eq("skill_id", skillRow.id)
        .maybeSingle();

      if (storeSetting && storeSetting.is_enabled === false) {
        throw new Error("Esta skill está desativada nas configurações do seu workspace. Ative-a antes de executar.");
      }
    }

    const promptWithProcedure = `
[PROCEDIMENTO OBRIGATÓRIO DA SKILL]
${definition.numberedProcedure.join("\n")}

[REGRAS DURAS]
${definition.hardRules.join("\n")}

[CRITÉRIO DE PRONTO]
${definition.definitionOfDone}

[PEDIDO DO USUÁRIO / ENTRADAS]
${input.userPrompt}
${input.inputs ? `\nDados complementares:\n${JSON.stringify(input.inputs, null, 2)}` : ""}
`.trim();

    // Execução mandatoriamente pela Porta Única (Prompt 02)
    const gatewayRes = await executeAiCoreGateway({
      task: definition.task,
      prompt: promptWithProcedure,
      systemPrompt: definition.systemPrompt,
      module: `ai-skill:${input.skillSlug}`,
      authContext: {
        userId: identity?.id || undefined,
        storeId: identity?.store_id || undefined,
        userRole: identity?.role,
      },
    });

    if (gatewayRes.success === false) {
      throw new Error(gatewayRes.error?.message || "Erro durante a execução da skill no gateway de IA.");
    }

    // Gravação da Execução na Tabela ai_skill_runs (Prompt 03 - Fase A/E)
    void supabase
      .from("ai_skill_runs")
      .insert({
        skill_id: skillRow.id,
        user_id: identity?.id || null,
        store_id: identity?.store_id || null,
        trigger_context: input.userPrompt.slice(0, 500),
        selection_reason: `Invocação explícita da skill ${input.skillSlug}`,
        inputs: { prompt: input.userPrompt, ...(input.inputs || {}) },
        outputs: { text: gatewayRes.result.text, parsedJson: gatewayRes.result.parsedJson },
        tokens_used: gatewayRes.metadata.usage.totalTokens,
        cost_usd: gatewayRes.metadata.costUsd,
        latency_ms: gatewayRes.metadata.latencyMs,
        accepted: true,
      })
      .then(({ error }) => {
        if (error) console.error("[ai-skills] Erro ao registrar run da skill:", error);
      });

    return {
      success: true,
      skillSlug: input.skillSlug,
      resultText: gatewayRes.result.text,
      parsedJson: gatewayRes.result.parsedJson,
      tokensUsed: gatewayRes.metadata.usage.totalTokens,
      costUsd: gatewayRes.metadata.costUsd,
      latencyMs: gatewayRes.metadata.latencyMs,
      provider: gatewayRes.metadata.provider,
      model: gatewayRes.metadata.model,
    };
  });

export interface UserSkillCatalogItemDTO {
  slug: string;
  name: string;
  description: string;
  category: string;
  triggerExplicit: string;
  isActive: boolean;
  runsCount: number;
}

const SKILL_CATALOG_META: Record<
  string,
  { name: string; description: string; category: string; triggerExplicit: string }
> = {
  commercial_proposal: {
    name: "Propostas Comerciais",
    description: "Redige propostas executivas com escopo, cronograma e tabela de investimentos.",
    category: "Vendas",
    triggerExplicit: "/proposta",
  },
  receipt_organizer: {
    name: "Organizador Fiscal & Recibos",
    description: "Lê comprovantes e extrai valores, datas e centros de custo para planilhas.",
    category: "Financeiro",
    triggerExplicit: "/recibo",
  },
  itinerary_architect: {
    name: "Arquiteto de Roteiros & Turismo",
    description: "Monta pacotes turísticos multi-dias com logística, hotelaria e precificação.",
    category: "Turismo",
    triggerExplicit: "/roteiro",
  },
  social_media_marketer: {
    name: "Diretor Social Media",
    description: "Gera posts, legendas e carrosséis otimizados para feed, retrato e stories.",
    category: "Marketing",
    triggerExplicit: "/post",
  },
  store_ops_auditor: {
    name: "Auditor Operacional & PDV",
    description: "Audita catálogo, estoque crítico, conversão de pedidos e gargalos de operação.",
    category: "Operações",
    triggerExplicit: "/auditar",
  },
  content_copywriter: {
    name: "Copywriter de Alta Conversão",
    description: "Cria textos persuasivos para páginas, banners, anúncios e atendimento WhatsApp.",
    category: "Conteúdo",
    triggerExplicit: "/copy",
  },
  pricing_strategist: {
    name: "Estrategista de Precificação",
    description: "Calcula margem, markup, combos promocionais e ponto de equilíbrio por produto.",
    category: "Financeiro",
    triggerExplicit: "/preco",
  },
  research_miner: {
    name: "Pesquisa Local & Concorrência",
    description: "Varre a base real de empresas e tendências locais para inteligência de mercado.",
    category: "Pesquisa",
    triggerExplicit: "/pesquisar",
  },
  contract_drafter: {
    name: "Minutas & Contratos Tabulares",
    description: "Estrutura contratos com cláusulas jurídicas e tabelas sincronizadas de obrigação.",
    category: "Jurídico",
    triggerExplicit: "/contrato",
  },
  squad_orchestrator: {
    name: "Fracionador de Demandas (Squads)",
    description: "Divide objetivos complexos em especialistas (@planner, @miner, @copywriter, @critic).",
    category: "Autônomo",
    triggerExplicit: "/squad",
  },
};

export async function getActiveSkillSlugsForUser(
  userId: string,
  storeId?: string | null
): Promise<string[]> {
  const supabase = getServerClient();
  const allSlugs = Array.from(
    new Set([...Object.keys(AI_SKILLS_REGISTRY), ...Object.keys(SKILL_CATALOG_META)])
  );
  const stateMap = new Map<string, boolean>(allSlugs.map((s) => [s, true]));

  if (storeId) {
    try {
      const { data: rows } = await (supabase as any)
        .from("workspace_skill_settings")
        .select("is_enabled, ai_skills!inner(slug)")
        .eq("store_id", storeId);
      if (Array.isArray(rows)) {
        for (const r of rows) {
          const slug = r?.ai_skills?.slug;
          if (slug) stateMap.set(slug, r.is_enabled !== false);
        }
      }
    } catch {
      // Fallback para preferências de usuário abaixo
    }
  }

  try {
    const { data: userPrefs } = await (supabase as any)
      .from("user_skill_preferences")
      .select("skill_slug, is_active")
      .eq("user_id", userId);

    if (Array.isArray(userPrefs)) {
      for (const p of userPrefs) {
        if (p?.skill_slug) {
          stateMap.set(p.skill_slug, Boolean(p.is_active));
        }
      }
    }
  } catch {
    // Tabela ainda não migrada no banco remoto: mantém padrão ativo
  }

  return Array.from(stateMap.entries())
    .filter(([, active]) => active)
    .map(([slug]) => slug);
}

export const listUserSkillsCatalog = createServerFn({ method: "GET" }).handler(
  async (): Promise<UserSkillCatalogItemDTO[]> => {
    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) return [];

    const supabase = getServerClient();
    const activeSlugs = new Set(
      await getActiveSkillSlugsForUser(identity.id, (identity as any).store_id)
    );

    const runCounts = new Map<string, number>();
    try {
      const { data: runs } = await (supabase as any)
        .from("ai_skill_runs")
        .select("ai_skills!inner(slug)")
        .eq("user_id", identity.id)
        .limit(200);
      if (Array.isArray(runs)) {
        for (const r of runs) {
          const slug = r?.ai_skills?.slug;
          if (slug) runCounts.set(slug, (runCounts.get(slug) || 0) + 1);
        }
      }
    } catch {
      // Ignora caso join não esteja disponível
    }

    const unified = new Map<string, { name: string; description: string; category: string; triggerExplicit: string }>();
    for (const [slug, reg] of Object.entries(AI_SKILLS_REGISTRY)) {
      unified.set(slug, {
        name: reg.name,
        description: reg.description,
        category: reg.riskTier,
        triggerExplicit: `/${slug}`,
      });
    }
    for (const [slug, meta] of Object.entries(SKILL_CATALOG_META)) {
      unified.set(slug, meta);
    }

    return Array.from(unified.entries()).map(([slug, meta]) => ({
      slug,
      name: meta.name,
      description: meta.description,
      category: meta.category,
      triggerExplicit: meta.triggerExplicit,
      isActive: activeSlugs.has(slug),
      runsCount: runCounts.get(slug) || 0,
    }));
  }
);

const toggleUserSkillSchema = z.object({
  skillSlug: z.string().min(2).max(100),
  isActive: z.boolean(),
});

export const toggleUserSkillActivation = createServerFn({ method: "POST" })
  .validator(toggleUserSkillSchema)
  .handler(async ({ data }): Promise<{ ok: boolean; skillSlug: string; isActive: boolean }> => {
    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) {
      throw new Error("Autenticação obrigatória para alterar skills do Copilot.");
    }

    const supabase = getServerClient();
    const now = new Date().toISOString();

    // 1. Persiste preferência no nível do usuário (civil & operadores)
    const { error: prefErr } = await (supabase as any)
      .from("user_skill_preferences")
      .upsert(
        {
          user_id: identity.id,
          skill_slug: data.skillSlug,
          is_active: data.isActive,
          updated_at: now,
        },
        { onConflict: "user_id,skill_slug" }
      );

    if (prefErr) {
      throw new Error(`Falha ao salvar preferência de skill: ${prefErr.message}`);
    }

    // 2. Se possuir store_id e a skill existir em ai_skills, espelha em workspace_skill_settings
    const storeId = (identity as any).store_id;
    if (storeId) {
      const { data: skillRow } = await (supabase as any)
        .from("ai_skills")
        .select("id")
        .eq("slug", data.skillSlug)
        .maybeSingle();

      if (skillRow?.id) {
        await (supabase as any).from("workspace_skill_settings").upsert(
          {
            store_id: storeId,
            skill_id: skillRow.id,
            is_enabled: data.isActive,
            updated_at: now,
          },
          { onConflict: "store_id,skill_id" }
        );
      }
    }

    return { ok: true, skillSlug: data.skillSlug, isActive: data.isActive };
  });

export const listEffectiveSkillsForCopilot = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid().optional().nullable() }).optional())
  .handler(async ({ data }) => {
    const identity = await getServerIdentity().catch(() => null);
    const { listEffectiveSkillsForUser } = await import("./copilot-skill-policy");
    const skills = await listEffectiveSkillsForUser({
      userId: identity?.id || null,
      storeId: data?.storeId || (identity as any)?.store_id || null,
    });
    return { skills };
  });

export const createCustomAiSkill = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional().nullable(),
      name: z.string().trim().min(3).max(80),
      description: z.string().trim().min(8).max(500),
      category: z.string().trim().min(2).max(40).default("operacional"),
      icon: z.string().trim().min(2).max(40).default("Brain"),
      allowedTools: z.array(z.string().trim().min(2).max(80)).max(30).default([]),
      systemInstructions: z.string().trim().min(10).max(4000),
      modelPreference: z.string().trim().max(80).optional().nullable(),
      riskTier: z.enum(["READ", "WRITE", "EXTERNAL_WRITE", "FINANCIAL"]).default("READ"),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) throw new Error("Autenticação obrigatória para criar skills customizadas.");
    const { createCustomSkillForUser } = await import("./copilot-skill-policy");
    return createCustomSkillForUser({
      identity,
      input: {
        ...data,
        storeId: data.storeId || (identity as any).store_id || null,
      },
    });
  });

export const updateCustomAiSkill = createServerFn({ method: "POST" })
  .validator(
    z.object({
      skillId: z.string().uuid(),
      storeId: z.string().uuid().optional().nullable(),
      name: z.string().trim().min(3).max(80).optional(),
      description: z.string().trim().min(8).max(500).optional(),
      category: z.string().trim().min(2).max(40).optional(),
      icon: z.string().trim().min(2).max(40).optional(),
      allowedTools: z.array(z.string().trim().min(2).max(80)).max(30).optional(),
      systemInstructions: z.string().trim().min(10).max(4000).optional(),
      modelPreference: z.string().trim().max(80).optional().nullable(),
      isActive: z.boolean().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) throw new Error("Autenticação obrigatória para editar skills customizadas.");
    const { updateCustomSkillForUser } = await import("./copilot-skill-policy");
    return updateCustomSkillForUser({ identity, input: data });
  });

export const deleteCustomAiSkill = createServerFn({ method: "POST" })
  .validator(z.object({ skillId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) throw new Error("Autenticação obrigatória para remover skills customizadas.");
    const { deleteCustomSkillForUser } = await import("./copilot-skill-policy");
    return deleteCustomSkillForUser({ identity, skillId: data.skillId });
  });
