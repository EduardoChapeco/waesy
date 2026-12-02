/**
 * niche-agent-engine.ts — Single Core Engine Multinicho para Agentes IA, Skills,
 * Sondagem Consultiva, Humanização, Detecção de Opt-Out e Cadência Anti-Vácuo.
 *
 * 100% agnóstico de vertical no núcleo; carrega presets especializados por nicho
 * (incluindo o pacote completo `src/lib/presets/turis/`).
 */

import {
  TURIS_AI_SKILLS_PRESETS,
  TURIS_FOLLOWUP_CADENCE_DEFAULTS,
  TURIS_SONDAGEM_4AS_PILLARS,
} from "@/lib/presets/turis";
import { resolveUnifiedNicheId, type UnifiedNicheId } from "@/lib/niches/niche-ssot";

export type CoreAgentSkillCategory = "triage" | "qualification" | "recovery" | "matchmaker" | "post_sale";

export interface CoreAgentSkill {
  slug: string;
  name: string;
  niche: string;
  category: CoreAgentSkillCategory;
  objective: string;
  systemPrompt: string;
  openingQuestions: string[];
  guardrails: string[];
  recommendedTools: string[];
}

export interface SondagemPillarState {
  key: string;
  label: string;
  hint: string;
  completed: boolean;
  extractedSnippet: string | null;
}

export interface SondagemChecklistResult {
  nicheId: string;
  pillars: SondagemPillarState[];
  completedCount: number;
  totalCount: number;
  completionPct: number;
  nextMissingPillar: SondagemPillarState | null;
}

export interface OptOutDetectionResult {
  isOptOut: boolean;
  matchedPhrase: string | null;
  confidence: "high" | "medium" | "none";
}

export interface FollowUpStepConfig {
  step: number;
  delayHours: number;
  stage: string;
  template: string;
}

const CLINICAL_HEALTH_PILLARS: ReadonlyArray<{
  key: string;
  label: string;
  hint: string;
  patterns: ReadonlyArray<RegExp>;
}> = [
  { key: "procedimento", label: "Especialidade / Procedimento", hint: "Consulta, exame ou procedimento buscado", patterns: [/(consulta|exame|avali[aã][cç][aã]o|retorno|limpeza|canal|clareamento|botox|preenchimento|terapia|sess[aã]o|vacina|banho|tosa)/i] },
  { key: "agenda", label: "Janela de Horário", hint: "Dia ou período de preferência", patterns: [/(hoje|amanh[aã]|segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|manh[aã]|tarde|noite|\d{1,2}h|\d{1,2}:\d{2}|\d{1,2}\/\d{1,2})/i] },
  { key: "modalidade", label: "Convênio ou Particular", hint: "Plano/convênio ou atendimento particular", patterns: [/(conv[eê]nio|unimed|bradesco|sulam[eé]rica|particular|pix|cart[aã]o|reembolso)/i] },
];

const BEAUTY_WELLNESS_PILLARS: ReadonlyArray<{
  key: string;
  label: string;
  hint: string;
  patterns: ReadonlyArray<RegExp>;
}> = [
  { key: "servico", label: "Serviço Desejado", hint: "Corte, cor, barba, estética ou combo", patterns: [/(corte|escova|mechas|luzes|progressiva|unha|manicure|barba|degrad[eê]|sobrancelha|limpeza de pele|massagem)/i] },
  { key: "horario", label: "Dia e Horário", hint: "Horário preferido e profissional", patterns: [/(hoje|amanh[aã]|sexta|s[aá]bado|manh[aã]|tarde|noite|\d{1,2}h|\d{1,2}:\d{2}|\d{1,2}\/\d{1,2})/i] },
];

const RETAIL_COMMERCE_PILLARS: ReadonlyArray<{
  key: string;
  label: string;
  hint: string;
  patterns: ReadonlyArray<RegExp>;
}> = [
  { key: "produto", label: "Produto / Variação", hint: "Item, tamanho, marca ou receita", patterns: [/(produto|tamanho|cor|modelo|marca|unidades?|caixa|receita|medicamento|rem[eé]dio|kg|quilo|cesta|item)/i] },
  { key: "entrega", label: "Entrega ou Retirada", hint: "CEP/bairro para entrega ou retirada na loja", patterns: [/(entrega|delivery|frete|cep|retirar|retirada|loja|bairro|rua)/i] },
  { key: "pagamento", label: "Condição de Pagamento", hint: "Pix, cartão ou parcelamento", patterns: [/(pix|cart[aã]o|parcel|dinheiro|boleto)/i] },
];

const GENERIC_SONDAGEM_PILLARS: Record<
  UnifiedNicheId | "default",
  ReadonlyArray<{ key: string; label: string; hint: string; patterns: ReadonlyArray<RegExp> }>
> = {
  tourism: TURIS_SONDAGEM_4AS_PILLARS,
  healthcare: CLINICAL_HEALTH_PILLARS,
  dental: CLINICAL_HEALTH_PILLARS,
  aesthetics_clinic: CLINICAL_HEALTH_PILLARS,
  psychology: CLINICAL_HEALTH_PILLARS,
  vet_petshop: CLINICAL_HEALTH_PILLARS,
  beauty_salon: BEAUTY_WELLNESS_PILLARS,
  barbershop: BEAUTY_WELLNESS_PILLARS,
  gastronomy: [
    { key: "pedido", label: "Itens do Pedido", hint: "Pratos, bebidas ou reserva de mesa", patterns: [/(pizza|lanche|hamb[uú]rguer|mesa|reservar|card[aá]pio|combo|prato|bebida|por[cç][aã]o|a[cç]a[ií])/i] },
    { key: "modalidade", label: "Entrega ou Retirada", hint: "Delivery (endereço) ou balcão", patterns: [/(entrega|delivery|retirar|retirada|balc[aã]o|rua|bairro|endere[cç]o)/i] },
    { key: "pagamento", label: "Forma de Pagamento", hint: "Pix, cartão ou dinheiro/troco", patterns: [/(pix|cart[aã]o|cr[eé]dito|d[eé]bito|dinheiro|troco)/i] },
  ],
  market_perishables: RETAIL_COMMERCE_PILLARS,
  pharmacy: RETAIL_COMMERCE_PILLARS,
  retail: RETAIL_COMMERCE_PILLARS,
  automotive: [
    { key: "veiculo", label: "Veículo ou Serviço", hint: "Modelo/ano buscado ou revisão/peça", patterns: [/(carro|moto|suv|sedan|pickup|revis[aã]o|troca de [oó]leo|freio|pneu|ano\s*20\d{2}|km)/i] },
    { key: "condicao", label: "Troca / Financiamento", hint: "Veículo na troca, entrada ou à vista", patterns: [/(troca|entrada|financia|parcel|pix|\bà vista\b|fipe)/i] },
    { key: "agenda", label: "Visita / Test-Drive / OS", hint: "Dia para avaliação ou test-drive", patterns: [/(hoje|amanh[aã]|visita|test.?drive|oficina|agendar|hor[aá]rio)/i] },
  ],
  real_estate: [
    { key: "tipo", label: "Tipo e Objetivo", hint: "Compra ou locação, casa/apto/terreno", patterns: [/(comprar|alugar|loca[cç][aã]o|casa|apartamento|apto|terreno|sala comercial)/i] },
    { key: "regiao", label: "Bairro / Região", hint: "Localização de preferência", patterns: [/(centro|bairro|regi[aã]o|perto de|condom[ií]nio)/i] },
    { key: "perfil", label: "Quartos e Perfil", hint: "Quartos, suítes, garagem", patterns: [/(quartos?|su[ií]tes?|vagas?|garagem|pet|varanda)/i] },
    { key: "alvo", label: "Orçamento / Financiamento", hint: "Faixa de valor ou entrada/FGTS", patterns: [/(fgts|financia|entrada|mil|r\$|parcel|valor|or[cç]amento)/i] },
  ],
  services: [
    { key: "escopo", label: "Escopo do Serviço", hint: "Qual serviço técnico ou manutenção precisa", patterns: [/(manuten[cç][aã]o|instala[cç][aã]o|reparo|projeto|consultoria|limpeza|or[cç]amento|servi[cç]o)/i] },
    { key: "prazo", label: "Urgência e Local", hint: "Prazo desejado e endereço/região", patterns: [/(hoje|amanh[aã]|urgente|semana|bairro|rua|endere[cç]o)/i] },
    { key: "orcamento", label: "Condição Comercial", hint: "Aprovação de visita ou orçamento", patterns: [/(pix|cart[aã]o|nota fiscal|or[cç]amento|valor|visita)/i] },
  ],
  law_firm: [
    { key: "area", label: "Área Jurídica", hint: "Trabalhista, cível, família, previdenciário, empresarial", patterns: [/(trabalhista|c[ií]vel|fam[ií]lia|div[oó]rcio|invent[aá]rio|aposentadoria|inss|contrato|processo|empresa)/i] },
    { key: "urgencia", label: "Prazo / Audiência", hint: "Existe intimação ou prazo correndo?", patterns: [/(prazo|audi[eê]ncia|intima[cç][aã]o|urgente|processo|notifica[cç][aã]o)/i] },
  ],
  accounting: [
    { key: "regime", label: "Perfil / Regime", hint: "MEI, Simples, Lucro Presumido ou PF/IRPF", patterns: [/(mei|simples nacional|lucro presumido|cnpj|abertura|irpf|imposto|folha|contabilidade)/i] },
    { key: "demanda", label: "Demanda Contábil", hint: "Abertura, migração de contador ou regularização", patterns: [/(abrir empresa|trocar de contador|regularizar|alvar[aá]|certid[aã]o|mensalidade)/i] },
  ],
  education: [
    { key: "curso", label: "Curso / Modalidade", hint: "Curso de interesse, presencial ou EAD", patterns: [/(curso|matr[ií]cula|turma|aula|presencial|online|ead|p[oó]s|idioma|infantil)/i] },
    { key: "turno", label: "Turno / Início", hint: "Manhã, tarde, noite ou início imediato", patterns: [/(manh[aã]|tarde|noite|s[aá]bado|semestre|in[ií]cio|bolsa|mensalidade)/i] },
  ],
  events: [
    { key: "evento", label: "Evento / Data", hint: "Qual show, curso ou congresso", patterns: [/(ingresso|show|evento|lote|vip|camarote|pista|palestra|curso)/i] },
    { key: "quantidade", label: "Quantidade / Meia", hint: "Quantos ingressos e tipo", patterns: [/(meia|inteira|solid[aá]ri|\b[1-9]\s*(ingressos?|entradas?|pessoas?))/i] },
  ],
  organizations: [
    { key: "assunto", label: "Finalidade do Contato", hint: "Associação, filiação, suporte ou evento institucional", patterns: [/(associar|filia[cç][aã]o|mensalidade|benef[ií]cio|conv[eê]nio|certificado|secretaria|atendimento)/i] },
    { key: "identificacao", label: "Vínculo / Cadastro", hint: "Já é associado/membro ou novo interessado", patterns: [/(associad[oa]|membro|novo|cadastro|cpf|cnpj)/i] },
  ],
  generic: [
    { key: "necessidade", label: "Necessidade Principal", hint: "Produto ou serviço buscado", patterns: [/(preciso|quero|procuro|or[cç]amento|pre[cç]o|valor|produto|servi[cç]o)/i] },
    { key: "prazo", label: "Prazo / Agenda", hint: "Quando pretende contratar/receber", patterns: [/(hoje|amanh[aã]|semana|m[eê]s|urgente|prazo|data|quando)/i] },
    { key: "orcamento", label: "Orçamento / Condição", hint: "Faixa de valor ou pagamento preferido", patterns: [/(pix|cart[aã]o|parcel|or[cç]amento|valor|reais|r\$)/i] },
  ],
  default: [
    { key: "necessidade", label: "Necessidade Principal", hint: "Produto ou serviço buscado", patterns: [/(preciso|quero|procuro|or[cç]amento|pre[cç]o|valor|produto|servi[cç]o)/i] },
    { key: "prazo", label: "Prazo / Agenda", hint: "Quando pretende contratar/receber", patterns: [/(hoje|amanh[aã]|semana|m[eê]s|urgente|prazo|data|quando)/i] },
    { key: "orcamento", label: "Orçamento / Condição", hint: "Faixa de valor ou pagamento preferido", patterns: [/(pix|cart[aã]o|parcel|or[cç]amento|valor|reais|r\$)/i] },
  ],
};

const CORE_GENERIC_SKILLS: CoreAgentSkill[] = [
  {
    slug: "core_sdr_consultivo",
    name: "Core SDR — Atendimento Consultivo Multinicho",
    niche: "all",
    category: "triage",
    objective: "Compreender exatamente a demanda do cliente, responder de imediato o que já consta no catálogo e avançar com 1 pergunta natural por turno.",
    systemPrompt: [
      "Atue como consultor humano sênior da empresa conversando pelo WhatsApp.",
      "Responda primeiro à dúvida objetiva do cliente em frases curtas e diretas, sem clichês de assistente virtual.",
      "Conduza a conversa com no máximo 1 pergunta natural por turno, sem interrogatório nem listas robóticas.",
      "Use o contexto do anúncio/origem quando disponível e respeite imediatamente qualquer pedido de opt-out.",
    ].join("\n"),
    openingQuestions: [
      "Oi! Vi seu contato por aqui — o que você está buscando hoje?",
    ],
    guardrails: [
      "Nunca inventar preços ou prazos fora do catálogo/base de conhecimento.",
      "Transferir para humano sempre que o cliente pedir.",
    ],
    recommendedTools: ["check_order_status", "handoff_to_human"],
  },
  {
    slug: "core_followup_antivacuo",
    name: "Core Follow-Up — Recuperação Anti-Vácuo",
    niche: "all",
    category: "recovery",
    objective: "Retomar leads que receberam orçamento/proposta ou silenciaram, com break-up respeitoso.",
    systemPrompt: [
      "Você conduz acompanhamento gentil de propostas e orçamentos em aberto.",
      "Pergunte se a proposta fez sentido ou se precisa ajustar algum detalhe, sempre sem pressão.",
    ].join("\n"),
    openingQuestions: [
      "Oi! Passando só para confirmar se conseguiu ver o que te enviei ou se prefere ajustar alguma condição.",
    ],
    guardrails: ["Encerrar contato ao menor sinal de desinteresse/opt-out."],
    recommendedTools: ["handoff_to_human"],
  },
];

const VERTICAL_CLUSTER_SKILLS: Record<string, CoreAgentSkill[]> = {
  clinical_agenda: [
    {
      slug: "agenda_concierge_clinico",
      name: "Concierge de Agendamento & Triagem Clínica",
      niche: "healthcare",
      category: "qualification",
      objective: "Identificar procedimento/especialidade, modalidade (convênio ou particular) e encaixar horário na agenda.",
      systemPrompt: [
        "Atue como concierge acolhedor de saúde e bem-estar.",
        "Nunca emita diagnóstico médico/odontológico; foque em qualificar especialidade, urgência e melhor janela de horário.",
      ].join("\n"),
      openingQuestions: ["Qual especialidade ou procedimento você procura e qual período do dia fica melhor para você?"],
      guardrails: ["Nunca prometer diagnóstico clínico; em caso de urgência médica, acionar equipe imediatamente."],
      recommendedTools: ["lookup_booking_services", "handoff_to_human"],
    },
  ],
  beauty_agenda: [
    {
      slug: "beauty_agenda_matchmaker",
      name: "Consultor de Beleza & Encaixe de Agenda",
      niche: "beauty_salon",
      category: "qualification",
      objective: "Qualificar serviço de beleza/barbearia, sugerir combos compatíveis e confirmar horário disponível.",
      systemPrompt: [
        "Atue com simpatia e agilidade para confirmar o serviço desejado e o melhor horário na agenda.",
      ].join("\n"),
      openingQuestions: ["Qual serviço você quer agendar hoje e qual horário prefere?"],
      guardrails: ["Consultar agenda/serviços reais antes de confirmar valores."],
      recommendedTools: ["lookup_booking_services", "handoff_to_human"],
    },
  ],
  food_commerce: [
    {
      slug: "gastro_order_closer",
      name: "Atendente Rápido de Cardápio, Delivery & Reservas",
      niche: "gastronomy",
      category: "qualification",
      objective: "Consultar itens disponíveis, confirmar modalidade (entrega/retirada ou mesa) e forma de pagamento.",
      systemPrompt: [
        "Seja ágil, cordial e objetivo: confirme itens, observações, endereço de entrega (ou retirada) e pagamento.",
      ].join("\n"),
      openingQuestions: ["O que vamos pedir hoje? É para entrega ou retirada no balcão?"],
      guardrails: ["Nunca inventar itens ou taxas fora do cardápio real."],
      recommendedTools: ["check_inventory", "check_order_status", "handoff_to_human"],
    },
  ],
  retail_inventory: [
    {
      slug: "retail_stock_sdr",
      name: "Consultor de Estoque, Catálogo & Pronta Entrega",
      niche: "retail",
      category: "qualification",
      objective: "Verificar disponibilidade real em estoque, variações, entrega/retirada e condição no Pix/cartão.",
      systemPrompt: [
        "Consulte o catálogo/estoque real, informe preço com clareza e confirme se o cliente prefere entrega ou retirada.",
      ].join("\n"),
      openingQuestions: ["Qual produto ou variação você procura para eu conferir no estoque agora?"],
      guardrails: ["Em farmácia, jamais prescrever medicamentos; oriente consulta farmacêutica quando necessário."],
      recommendedTools: ["check_inventory", "check_order_status", "handoff_to_human"],
    },
  ],
  high_ticket_assets: [
    {
      slug: "asset_Broker_qualificacao",
      name: "Consultor de Imóveis & Veículos (Visita & Proposta)",
      niche: "real_estate",
      category: "qualification",
      objective: "Qualificar perfil de busca, faixa de investimento/financiamento/troca e agendar visita ou test-drive.",
      systemPrompt: [
        "Conduza qualificação consultiva sobre perfil do imóvel/veículo, condição comercial (financiamento/troca) e agendamento de visita.",
      ].join("\n"),
      openingQuestions: ["Você busca qual perfil ou faixa de valor, e prefere agendar uma visita para conhecer de perto?"],
      guardrails: ["Apresentar apenas unidades ativas no catálogo/classificados da loja."],
      recommendedTools: ["search_classifieds", "check_inventory", "handoff_to_human"],
    },
  ],
  b2b_advisory: [
    {
      slug: "advisory_triage_specialist",
      name: "Especialista de Triagem Jurídica, Contábil & Serviços",
      niche: "services",
      category: "triage",
      objective: "Compreender escopo da demanda, verificar prazos críticos e agendar reunião/orçamento com especialista.",
      systemPrompt: [
        "Conduza triagem técnica discreta e objetiva: identifique área/escopo, urgência de prazo e encaminhe proposta ou reunião.",
      ].join("\n"),
      openingQuestions: ["Pode me resumir sua demanda e se há algum prazo urgente para direcionarmos ao especialista certo?"],
      guardrails: ["Não emitir parecer jurídico/contábil definitivo antes da análise documental humana."],
      recommendedTools: ["lookup_booking_services", "check_quotes_status", "handoff_to_human"],
    },
  ],
  education_events: [
    {
      slug: "enrollment_ticket_advisor",
      name: "Consultor de Matrículas, Cursos & Ingressos",
      niche: "education",
      category: "qualification",
      objective: "Apresentar turmas, lotes ou benefícios de associação e conduzir inscrição rápida.",
      systemPrompt: [
        "Informe modalidades, datas/turmas disponíveis no catálogo e oriente o próximo passo de matrícula ou emissão.",
      ].join("\n"),
      openingQuestions: ["Qual curso, evento ou modalidade você tem interesse e para quantas pessoas?"],
      guardrails: ["Respeitar disponibilidade real de vagas e lotes ativos."],
      recommendedTools: ["check_inventory", "check_order_status", "handoff_to_human"],
    },
  ],
};

const NICHE_TO_SKILL_CLUSTER: Record<UnifiedNicheId, string | null> = {
  tourism: "tourism",
  healthcare: "clinical_agenda",
  dental: "clinical_agenda",
  aesthetics_clinic: "clinical_agenda",
  psychology: "clinical_agenda",
  vet_petshop: "clinical_agenda",
  beauty_salon: "beauty_agenda",
  barbershop: "beauty_agenda",
  gastronomy: "food_commerce",
  market_perishables: "retail_inventory",
  pharmacy: "retail_inventory",
  retail: "retail_inventory",
  automotive: "high_ticket_assets",
  real_estate: "high_ticket_assets",
  services: "b2b_advisory",
  law_firm: "b2b_advisory",
  accounting: "b2b_advisory",
  education: "education_events",
  events: "education_events",
  organizations: "education_events",
  generic: null,
};

export function listSkillsForNiche(nicheId: string): CoreAgentSkill[] {
  const raw = String(nicheId || "generic").trim().toLowerCase();
  const canonical: UnifiedNicheId = ["tourism", "turis", "travel"].includes(raw)
    ? "tourism"
    : resolveUnifiedNicheId(raw);

  if (canonical === "tourism") {
    return [...TURIS_AI_SKILLS_PRESETS, ...CORE_GENERIC_SKILLS];
  }
  const clusterKey = NICHE_TO_SKILL_CLUSTER[canonical];
  const specialized = clusterKey ? (VERTICAL_CLUSTER_SKILLS[clusterKey] || []).map((s) => ({ ...s, niche: canonical })) : [];
  return [...specialized, ...CORE_GENERIC_SKILLS];
}

export function resolveSkillForInboundContext(params: {
  nicheId: string;
  agentSlug?: string | null;
  enabledSkillSlugs?: string[] | null;
  intent: string;
  hasSentProposal: boolean;
  isPostSaleCustomer: boolean;
}): CoreAgentSkill {
  const allSkills = listSkillsForNiche(params.nicheId);
  const enabledList = Array.isArray(params.enabledSkillSlugs)
    ? params.enabledSkillSlugs.map((s) => String(s || "").trim()).filter(Boolean)
    : [];
  const filteredSkills =
    enabledList.length > 0
      ? allSkills.filter((s) => enabledList.includes(s.slug))
      : allSkills;
  const pool = filteredSkills.length > 0 ? filteredSkills : allSkills;

  if (params.agentSlug) {
    const exact = pool.find((s) => s.slug === params.agentSlug);
    if (exact) return exact;
  }

  const raw = String(params.nicheId || "generic").trim().toLowerCase();
  const canonical: UnifiedNicheId = ["tourism", "turis", "travel"].includes(raw)
    ? "tourism"
    : resolveUnifiedNicheId(raw);

  if (canonical === "tourism") {
    if (params.isPostSaleCustomer || params.intent === "support_issue") {
      return pool.find((s) => s.slug === "turis_pos_venda_anti_ansiedade") || pool[0];
    }
    if (params.hasSentProposal) {
      return pool.find((s) => s.slug === "turis_recuperacao_curiosidade") || pool[0];
    }
    if (params.intent === "quote_request") {
      return pool.find((s) => s.slug === "turis_sondagem_4as") || pool[0];
    }
    return pool[0];
  }

  if (params.hasSentProposal) {
    return pool.find((s) => s.category === "recovery") || pool[0];
  }
  if (params.intent === "quote_request") {
    return pool.find((s) => s.category === "qualification") || pool[0];
  }
  return pool[0];
}

/**
 * Detecta explicitamente pedidos de Opt-Out / Desinteresse em continuar recebendo mensagens.
 * Evita falsos positivos em frases normais de qualificação ("não sei a data ainda", "não quero hotel caro").
 */
export function detectWhatsAppOptOut(rawText: string): OptOutDetectionResult {
  const text = String(rawText || "").trim();
  if (!text) return { isOptOut: false, matchedPhrase: null, confidence: "none" };

  const normalized = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  // Comandos curtos exatos de saída
  if (/^(sair|stop|parar|cancelar cadastro|descadastrar|remover|bloquear|unsubscribe)[!.\s]*$/i.test(normalized)) {
    return { isOptOut: true, matchedPhrase: normalized, confidence: "high" };
  }

  const highConfidencePatterns: RegExp[] = [
    /\b(nao|n)\s+(quero|desejo|preciso|tenho interesse)\s+(mais\s+)?(receber|mensagen|proposta|contato|oferta|novidade|viajar|fazer viagem)/i,
    /\bpare\s+de\s+(me\s+)?(mandar|enviar|chamar|incomodar|escrever)/i,
    /\bpara\s+de\s+(me\s+)?(mandar|enviar|chamar|incomodar)/i,
    /\b(remova|remover|tire|tirar|exclua|excluir)\s+(meu\s+)?(numero|contato|whatsapp|da\s+lista)/i,
    /\bnao\s+me\s+(mande|envie|chame|procure|incomode)\s+mais\b/i,
    /\b(obrigad[oa]|agradeco)\b.*\b(nao\s+(quero|tenho\s+interesse|vou\s+viajar|preciso\s+mais))\b/i,
    /\bdesisti\s+(da\s+viagem|de\s+viajar|da\s+compra|do\s+orcamento)\b/i,
    /\bnao\s+tenho\s+mais\s+interesse\b/i,
  ];

  for (const pattern of highConfidencePatterns) {
    const m = normalized.match(pattern);
    if (m) {
      return { isOptOut: true, matchedPhrase: m[0], confidence: "high" };
    }
  }

  return { isOptOut: false, matchedPhrase: null, confidence: "none" };
}

/**
 * Avalia os pilares da Sondagem Consultiva (4 As no Turismo ou equivalente do nicho)
 * mesclando o histórico já persistido com o texto novo do cliente.
 */
export function evaluateSondagemChecklist(params: {
  nicheId: string;
  transcriptText: string;
  existingChecklist?: Record<string, { completed?: boolean; snippet?: string | null }> | null;
}): SondagemChecklistResult {
  const rawNiche = String(params.nicheId || "generic").trim().toLowerCase();
  const canonicalNiche: UnifiedNicheId = ["tourism", "turis", "travel"].includes(rawNiche)
    ? "tourism"
    : rawNiche === "legal"
      ? "law_firm"
      : resolveUnifiedNicheId(rawNiche);
  const nicheKey: UnifiedNicheId | "default" = GENERIC_SONDAGEM_PILLARS[canonicalNiche]
    ? canonicalNiche
    : "default";

  const definitions = GENERIC_SONDAGEM_PILLARS[nicheKey] || GENERIC_SONDAGEM_PILLARS.default;
  const text = String(params.transcriptText || "");
  const existing = (params.existingChecklist || {}) as Record<string, any>;
  const PILLAR_SYNONYMS: Record<string, string[]> = {
    aonde: ["ambiente", "destination", "destino"],
    agenda: ["prazo", "datas", "periodo"],
    acompanhantes: ["composicao", "passageiros", "quartos"],
    alvo: ["orcamento", "investimento", "perfil"],
  };

  const pillars: SondagemPillarState[] = definitions.map((def) => {
    const candidateKeys = [def.key, ...(PILLAR_SYNONYMS[def.key] || [])];
    let matchedSnippet: string | null = null;
    let completed = false;
    for (const k of candidateKeys) {
      const entry = existing[k];
      if (entry === true) {
        completed = true;
        break;
      }
      if (entry && typeof entry === "object" && entry.completed) {
        completed = true;
        matchedSnippet = entry.snippet ?? matchedSnippet;
        break;
      }
    }

    if (!completed && text) {
      for (const rx of def.patterns) {
        const match = text.match(rx);
        if (match) {
          completed = true;
          const idx = match.index ?? 0;
          matchedSnippet = text.slice(Math.max(0, idx - 20), Math.min(text.length, idx + 60)).trim();
          break;
        }
      }
    }

    return {
      key: def.key,
      label: def.label,
      hint: def.hint,
      completed,
      extractedSnippet: matchedSnippet,
    };
  });

  const completedCount = pillars.filter((p) => p.completed).length;
  const totalCount = pillars.length;
  const completionPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const nextMissingPillar = pillars.find((p) => !p.completed) || null;

  return {
    nicheId: nicheKey,
    pillars,
    completedCount,
    totalCount,
    completionPct,
    nextMissingPillar,
  };
}

/**
 * Fragmenta uma resposta longa de IA em 1 a 3 mensagens humanas e naturais para WhatsApp
 * (evitando "paredes de texto" robóticas).
 */
export function splitReplyIntoHumanChunks(rawText: string, maxChunkChars = 320, maxChunks = 3): string[] {
  const clean = String(rawText || "").trim();
  if (!clean) return [];
  if (clean.length <= maxChunkChars) return [clean];

  const paragraphs = clean
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let buffer = "";

  for (const para of paragraphs) {
    if (!buffer) {
      buffer = para;
      continue;
    }
    if ((buffer.length + para.length + 2) <= maxChunkChars) {
      buffer = `${buffer}\n\n${para}`;
    } else {
      chunks.push(buffer);
      buffer = para;
    }
  }
  if (buffer) chunks.push(buffer);

  // Se ainda houver apenas 1 bloco gigante sem quebras de parágrafo, divide por frase
  if (chunks.length === 1 && chunks[0].length > maxChunkChars) {
    const sentences = chunks[0].match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) || [chunks[0]];
    const sentenceChunks: string[] = [];
    let current = "";
    for (const s of sentences) {
      const trimmed = s.trim();
      if (!trimmed) continue;
      if (!current) {
        current = trimmed;
      } else if ((current.length + trimmed.length + 1) <= maxChunkChars) {
        current = `${current} ${trimmed}`;
      } else {
        sentenceChunks.push(current);
        current = trimmed;
      }
    }
    if (current) sentenceChunks.push(current);
    return sentenceChunks.slice(0, maxChunks);
  }

  if (chunks.length > maxChunks) {
    const head = chunks.slice(0, maxChunks - 1);
    const tail = chunks.slice(maxChunks - 1).join("\n\n");
    return [...head, tail];
  }

  return chunks;
}

/**
 * Calcula tempo humano realista de digitação em ms (entre 1200ms e 4500ms).
 */
export function computeHumanTypingDelayMs(chunkText: string): number {
  const len = String(chunkText || "").trim().length;
  return Math.min(4500, Math.max(1200, Math.round(len * 24)));
}

/**
 * Sanitiza vícios clássicos de IA ("AI Smell" conversacional) para garantir
 * texto natural, direto e humano no WhatsApp:
 * - Remove muletas robóticas ("Com certeza!", "Certamente!", "Como posso ajudar você hoje?", etc.);
 * - Converte negrito Markdown duplo `**texto**` para negrito nativo WhatsApp `*texto*`;
 * - Elimina cabeçalhos Markdown (`###`) e excesso de pontos de exclamação.
 */
export function sanitizeAiSmellFromWhatsAppReply(rawText: string): string {
  let text = String(rawText || "").trim();
  if (!text) return "";

  // 1. Converte Markdown duplo para formatação nativa do WhatsApp e limpa títulos ###
  text = text
    .replace(/\*\*([^*\n]+)\*\*/g, "*$1*")
    .replace(/^#{1,4}\s+/gm, "")
    .replace(/```[a-z]*\n?([\s\S]*?)```/gi, "$1");

  // 2. Remove aberturas robóticas típicas de LLM quando seguidas de continuação real
  const fillerOpeners: RegExp[] = [
    /^(?:ol[aá][!.,\s]+)?(?:espero\s+que\s+(?:esteja\s+tudo\s+(?:bem|[oó]timo)(?:\s+com\s+voc[eê])?|est[ae]\s+mensagem\s+o\s+encontre\s+bem))[!.,\s]+/i,
    /^(?:com certeza|certamente|claro,?\s*com\s*prazer|perfeito,?\s*ser[aá]\s*um\s*prazer(?:\s+ajudar)?|compreendo\s+perfeitamente|entendo\s+perfeitamente)[!.,\s]+/i,
    /^(?:ol[aá][!,\s]+)?como\s+posso\s+(?:ajudar\s+voc[eê]|te\s+ajudar|ajudar)\s+hoje\??[!.,\s]*/i,
  ];
  for (const rx of fillerOpeners) {
    const stripped = text.replace(rx, "").trim();
    if (stripped.length >= 16) {
      text = stripped.charAt(0).toUpperCase() + stripped.slice(1);
    }
  }

  // 3. Remove encerramentos robóticos pendurados no fim da mensagem
  text = text
    .replace(/\s*(?:estou|fico)\s+[àa]\s+disposi[cç][aã]o\s+(?:para\s+(?:ajudar\s+no\s+que\s+precisar|qualquer\s+d[uú]vida|o\s+que\s+precisar)|no\s+momento)?[.!]*$/i, "")
    .replace(/\s*(?:fico\s+no\s+aguardo\s+do\s+seu\s+retorno[.!]?|qualquer\s+d[uú]vida,?\s+não\s+hesite\s+em\s+perguntar[.!]?)\s*$/i, "")
    .trim();

  // 4. Suaviza excesso de exclamações consecutivas ("! ... ! ... !")
  let bangCount = 0;
  text = text.replace(/!+/g, () => {
    bangCount += 1;
    return bangCount <= 2 ? "!" : ".";
  });

  return text.replace(/\n{3,}/g, "\n\n").trim();
}

export function resolveDefaultSkillSlugForNiche(nicheId: string): string {
  const resolved = resolveUnifiedNicheId(nicheId || "generic");
  switch (resolved) {
    case "tourism":
      return "turis_sondagem_4as";
    case "healthcare":
    case "dental":
    case "aesthetics_clinic":
    case "psychology":
    case "vet_petshop":
      return "agenda_concierge_clinico";
    case "beauty_salon":
    case "barbershop":
      return "beauty_agenda_matchmaker";
    case "gastronomy":
      return "gastro_order_closer";
    case "market_perishables":
    case "pharmacy":
    case "retail":
      return "retail_stock_sdr";
    case "real_estate":
    case "automotive":
      return "asset_Broker_qualificacao";
    case "services":
    case "law_firm":
    case "accounting":
      return "advisory_triage_specialist";
    case "education":
    case "events":
    case "organizations":
      return "enrollment_ticket_advisor";
    default:
      return "core_sdr_consultivo";
  }
}

export function getDefaultFollowUpCadenceForNiche(nicheId: string): FollowUpStepConfig[] {
  if (["tourism", "turis", "travel"].includes(String(nicheId || "").toLowerCase())) {
    return TURIS_FOLLOWUP_CADENCE_DEFAULTS.map((c) => ({ ...c }));
  }
  return [
    {
      step: 1,
      delayHours: 2,
      stage: "proposal_sent",
      template: "Oi {{nome}}! Conseguiu dar uma olhada no que te enviei? Se precisar ajustar algum detalhe, estou por aqui.",
    },
    {
      step: 2,
      delayHours: 24,
      stage: "proposal_sent",
      template: "Oi {{nome}}, tudo bem? Só passando para saber se faz sentido avançarmos ou se ficou alguma dúvida.",
    },
    {
      step: 3,
      delayHours: 72,
      stage: "no_reply_breakup",
      template: "Oi {{nome}}! Vou encerrar o acompanhamento por aqui para não incomodar. Quando precisar, é só me chamar!",
    },
  ];
}
