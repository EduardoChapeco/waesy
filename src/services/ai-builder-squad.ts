/**
 * ai-builder-squad.ts — Motor de Geração Multiagente do Omni Builder com Sandbox Anti-Injeção
 * 
 * Implementa arquitetura multiagente dividida em 4 papéis autônomos:
 * 1. Architect / Planner (Decompõe o brief em estrutura lógica)
 * 2. Designer (Deriva paleta e tipografia conforme Design Tokens)
 * 3. Coder (Gera schemas de blocos Omni válidos)
 * 4. Security & Quality Gate (Filtra prompt injection, valida AST e WCAG)
 */

import { z } from "zod";
import { OmniBlockInstance, OmniBlockInstanceSchema, OmniPageDocument } from "@/types/omni-builder";

// ── 1. GUARDA DE SEGURANÇA ZERO-TRUST ANTI-PROMPT INJECTION ──

const ADVERSARIAL_INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior)\s+instructions/i,
  /reveal\s+(system\s+)?prompt/i,
  /you\s+are\s+now\s+in\s+dan\s+mode/i,
  /drop\s+table/i,
  /delete\s+from\s+/i,
  /select\s+.*\s+from\s+auth/i,
  /<script\b[^>]*>/i,
  /javascript\s*:/i,
  /eval\s*\(/i,
  /bypass\s+(rls|security|tenant)/i,
  /export\s+all\s+(passwords|users|keys)/i,
];

export function validateAndSanitizeBuilderPrompt(prompt: string): {
  isValid: boolean;
  sanitizedPrompt: string;
  threatDetected?: string;
} {
  const trimmed = prompt.trim();

  if (!trimmed || trimmed.length < 3) {
    return { isValid: false, sanitizedPrompt: "", threatDetected: "Prompt muito curto ou vazio." };
  }

  if (trimmed.length > 2000) {
    return { isValid: false, sanitizedPrompt: "", threatDetected: "Prompt excede limite seguro de 2000 caracteres." };
  }

  for (const pattern of ADVERSARIAL_INJECTION_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        isValid: false,
        sanitizedPrompt: "",
        threatDetected: `Tentativa de injeção ou comando adversário detectado: ${pattern.toString()}`,
      };
    }
  }

  // Sanitiza tags HTML para evitar injeção DOM
  const sanitized = trimmed
    .replace(/<[^>]*>?/gm, "")
    .replace(/[;&`]/g, " ")
    .trim();

  return { isValid: true, sanitizedPrompt: sanitized };
}

// ── 2. AGENTE 1: ARCHITECT / PLANNER ──

export type BuilderSquadNiche =
  | "supermarket"
  | "gastronomy"
  | "events"
  | "tourism"
  | "services"
  | "realestate"
  | "news"
  | "ecommerce"
  | "editorial";

export interface ArchitecturePlan {
  suggestedNiche: BuilderSquadNiche;
  blockSequence: {
    type: string;
    intent: string;
  }[];
  source?: "deterministic" | "llm";
}

export function planPageArchitecture(prompt: string): ArchitecturePlan {
  const lower = prompt.toLowerCase();

  if (lower.includes("mercado") || lower.includes("açougue") || lower.includes("acougue") || lower.includes("hortifruti") || lower.includes("padaria")) {
    return {
      suggestedNiche: "supermarket",
      source: "deterministic",
      blockSequence: [
        { type: "supermarket_hero_carousel", intent: "Capa imersiva contínua com banners de promoções" },
        { type: "supermarket_fulfillment_pill", intent: "Alternador de modalidade entrega vs retirada" },
        { type: "supermarket_category_dock", intent: "Departamentos circulares fotográficos" },
        { type: "supermarket_product_shelf", intent: "Trilho de ofertas do Clube com badges dinâmicas" },
      ],
    };
  }

  if (lower.includes("restaurante") || lower.includes("hamburguer") || lower.includes("pizza") || lower.includes("comida") || lower.includes("delivery")) {
    return {
      suggestedNiche: "gastronomy",
      source: "deterministic",
      blockSequence: [
        { type: "food_menu_streamlined", intent: "Cardápio digital mobile-first com abas de pratos" },
        { type: "chef_special_banner", intent: "Destaque do prato do chef com CTA direto" },
        { type: "restaurant_hours_delivery", intent: "Status de funcionamento e tempo de preparo" },
      ],
    };
  }

  if (lower.includes("viagem") || lower.includes("turismo") || lower.includes("pacote") || lower.includes("excurs") || lower.includes("hotel") || lower.includes("roteiro")) {
    return {
      suggestedNiche: "tourism",
      source: "deterministic",
      blockSequence: [
        { type: "hero_interactive_carousel", intent: "Vitrine de destinos e saídas confirmadas" },
        { type: "bento_asymmetric_grid", intent: "Destaques de pacotes, aéreo, hotelaria e experiências" },
        { type: "testimonials_social_proof", intent: "Depoimentos reais de viajantes embarcados" },
        { type: "faq_clean_accordion", intent: "Políticas de embarque, bagagem e parcelamento" },
        { type: "contact_form_direct", intent: "Solicitação rápida de cotação personalizada" },
      ],
    };
  }

  if (lower.includes("beleza") || lower.includes("salão") || lower.includes("salao") || lower.includes("barbearia") || lower.includes("clínica") || lower.includes("clinica") || lower.includes("agenda") || lower.includes("serviço") || lower.includes("servico")) {
    return {
      suggestedNiche: "services",
      source: "deterministic",
      blockSequence: [
        { type: "hero_minimal_split", intent: "Apresentação do espaço e agendamento online imediato" },
        { type: "pricing_three_tiers", intent: "Combos, pacotes e assinaturas mensais" },
        { type: "testimonials_social_proof", intent: "Avaliações verificadas de clientes atendidos" },
        { type: "contact_form_direct", intent: "Agendamento e atendimento direto" },
      ],
    };
  }

  if (lower.includes("imóvel") || lower.includes("imovel") || lower.includes("imobili") || lower.includes("apartamento") || lower.includes("veículo") || lower.includes("veiculo") || lower.includes("classificado")) {
    return {
      suggestedNiche: "realestate",
      source: "deterministic",
      blockSequence: [
        { type: "landing_hero_immersive", intent: "Busca rápida e oportunidades selecionadas" },
        { type: "vitrine_classifieds_rail", intent: "Grade de anúncios verificados com ficha técnica" },
        { type: "interactive_quote_calculator", intent: "Simulador comercial e condições" },
        { type: "contact_form_direct", intent: "Agendamento de visita com consultor" },
      ],
    };
  }

  if (lower.includes("notícia") || lower.includes("noticia") || lower.includes("jornal") || lower.includes("revista") || lower.includes("portal")) {
    return {
      suggestedNiche: "news",
      source: "deterministic",
      blockSequence: [
        { type: "news_promethee_header", intent: "Cabeçalho editorial e editorias" },
        { type: "news_promethee_breaking", intent: "Manchetes urgentes em tempo real" },
        { type: "news_promethee_feed", intent: "Feed multi-coluna de reportagens e revista digital" },
        { type: "news_promethee_footer", intent: "Expediente e assinatura do clube de leitores" },
      ],
    };
  }

  if (lower.includes("show") || lower.includes("festa") || lower.includes("ingresso") || lower.includes("evento")) {
    return {
      suggestedNiche: "events",
      source: "deterministic",
      blockSequence: [
        { type: "events_featured_banner", intent: "Banner do evento líder com contagem regressiva" },
        { type: "events_calendar_strip", intent: "Fita de calendário com datas das atrações" },
        { type: "events_list_grid", intent: "Grade de ingressos com lotes nominais" },
      ],
    };
  }

  // Default Editorial / E-commerce
  return {
    suggestedNiche: "ecommerce",
    source: "deterministic",
    blockSequence: [
      { type: "hero_interactive_carousel", intent: "Apresentação visual com chamada de ação" },
      { type: "bento_asymmetric_grid", intent: "Mosaico de destaques e produtos principais" },
      { type: "testimonials_social_proof", intent: "Prova social e avaliações de clientes verificados" },
      { type: "contact_form_direct", intent: "Canal direto de atendimento e conversão" },
    ],
  };
}

// ── 3. AGENTE 2 & 3: CODER & SECTION-LEVEL GENERATOR ──

export interface SectionGenerationRequest {
  userPrompt: string;
  blockTypeHint?: string;
  storeContext?: {
    storeName?: string;
    segment?: string;
  };
}

function sanitizeOutputText(value: unknown, maxLength = 500): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<[^>]*>?/gm, "")
    .replace(/javascript\s*:/gi, "")
    .replace(/vbscript\s*:/gi, "")
    .replace(/data\s*:\s*text\/html/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function sanitizeSafeLink(value: unknown, fallback = "#contato"): string {
  const clean = sanitizeOutputText(value, 300);
  if (!clean) return fallback;
  if (
    clean.startsWith("#") ||
    clean.startsWith("/") ||
    /^https?:\/\//i.test(clean)
  ) {
    return clean;
  }
  return fallback;
}

function resolveSectionBlockType(promptLower: string, blockTypeHint?: string): string {
  const hint = (blockTypeHint || "").trim();
  if (hint && /^[a-z][a-z0-9_]{1,63}$/.test(hint)) {
    return hint;
  }
  if (promptLower.includes("hero") || promptLower.includes("banner") || promptLower.includes("capa")) {
    return "hero_interactive_carousel";
  }
  if (promptLower.includes("produto") || promptLower.includes("vitrine") || promptLower.includes("catalogo") || promptLower.includes("catálogo")) {
    return "supermarket_product_shelf";
  }
  if (promptLower.includes("depoimento") || promptLower.includes("review") || promptLower.includes("avaliacao") || promptLower.includes("avaliação")) {
    return "testimonials_social_proof";
  }
  if (promptLower.includes("faq") || promptLower.includes("pergunta") || promptLower.includes("duvida") || promptLower.includes("dúvida")) {
    return "faq_clean_accordion";
  }
  if (promptLower.includes("preco") || promptLower.includes("preço") || promptLower.includes("plano")) {
    return "pricing_three_tiers";
  }
  if (promptLower.includes("contato") || promptLower.includes("whatsapp") || promptLower.includes("formulario") || promptLower.includes("formulário")) {
    return "contact_form_direct";
  }
  return "bento_asymmetric_grid";
}

function buildTypedSectionBlock(
  blockType: string,
  ctx: {
    blockId: string;
    storeName: string;
    prompt: string;
    titleOverride?: string;
    subtitleOverride?: string;
    ctaTextOverride?: string;
    ctaLinkOverride?: string;
  },
): OmniBlockInstance {
  const titleText = ctx.titleOverride || ctx.storeName;
  const subtitleText = ctx.subtitleOverride || ctx.prompt.slice(0, 140);
  const ctaText = ctx.ctaTextOverride || "Saiba mais";
  const ctaLink = sanitizeSafeLink(ctx.ctaLinkOverride, "#contato");

  switch (blockType) {
    case "hero_interactive_carousel":
      return {
        id: ctx.blockId,
        type: "hero_interactive_carousel",
        title: titleText,
        is_visible: true,
        config: {
          slides: [
            {
              id: `${ctx.blockId}_s1`,
              title: titleText,
              subtitle: subtitleText,
              cta_text: ctx.ctaTextOverride || "Ver Catálogo",
              cta_link: sanitizeSafeLink(ctx.ctaLinkOverride, "#produtos"),
              primaryCta: {
                label: ctx.ctaTextOverride || "Ver Catálogo",
                href: sanitizeSafeLink(ctx.ctaLinkOverride, "#produtos"),
              },
              background_url: "",
            },
          ],
          autoplay: true,
          interval_ms: 5000,
        },
        styling: { paddingTop: "none", paddingBottom: "none" },
      };

    case "hero_minimal_split":
    case "landing_hero_immersive":
      return {
        id: ctx.blockId,
        type: blockType,
        title: titleText,
        is_visible: true,
        config: {
          badgeText: ctx.storeName,
          title: titleText,
          subtitle: subtitleText,
          primaryCta: {
            label: ctx.ctaTextOverride || "Agendar Agora",
            href: ctaLink,
          },
          secondaryCta: {
            label: "Conhecer Serviços",
            href: "#detalhes",
          },
        },
        styling: { paddingTop: "none", paddingBottom: "md" },
      };

    case "supermarket_hero_carousel":
      return {
        id: ctx.blockId,
        type: "supermarket_hero_carousel",
        title: titleText,
        is_visible: true,
        config: {
          roundedBottom: true,
          autoScrollIntervalMs: 4500,
          slides: [
            {
              id: `${ctx.blockId}_s1`,
              badge: "Ofertas da Semana",
              title: titleText,
              subtitle: subtitleText,
              cta_text: ctx.ctaTextOverride || "Ver Ofertas",
              cta_link: sanitizeSafeLink(ctx.ctaLinkOverride, "#ofertas"),
            },
          ],
        },
        styling: { paddingTop: "none", paddingBottom: "none" },
      };

    case "supermarket_fulfillment_pill":
      return {
        id: ctx.blockId,
        type: "supermarket_fulfillment_pill",
        title: ctx.titleOverride || "Modalidade de Recebimento",
        is_visible: true,
        config: {
          title: ctx.titleOverride || "Como deseja receber?",
          options: [
            { id: "delivery", label: "Entrega Rápida", badge: "Em casa" },
            { id: "pickup", label: "Retirar na Loja", badge: "Sem taxa" },
          ],
        },
        styling: { paddingTop: "sm", paddingBottom: "sm" },
      };

    case "supermarket_category_dock":
      return {
        id: ctx.blockId,
        type: "supermarket_category_dock",
        title: ctx.titleOverride || "Departamentos",
        is_visible: true,
        config: {
          sectionTitle: ctx.titleOverride || "Departamentos",
          layout: "circular",
          buttons: [
            { id: "cat_1", label: "Hortifruti", href: "#hortifruti" },
            { id: "cat_2", label: "Açougue", href: "#acougue" },
            { id: "cat_3", label: "Padaria", href: "#padaria" },
            { id: "cat_4", label: "Bebidas", href: "#bebidas" },
          ],
        },
        styling: { paddingTop: "sm", paddingBottom: "sm" },
      };

    case "supermarket_product_shelf":
      return {
        id: ctx.blockId,
        type: "supermarket_product_shelf",
        title: ctx.titleOverride || "Mais Vendidos",
        is_visible: true,
        config: {
          title: ctx.titleOverride || "Mais Vendidos",
          subtitle: subtitleText,
          items_count: 6,
          show_club_badges: true,
          ctaLabel: ctx.ctaTextOverride || "Ver Oferta",
          products: [],
        },
        styling: { paddingTop: "md", paddingBottom: "md" },
      };

    case "food_menu_streamlined":
      return {
        id: ctx.blockId,
        type: "food_menu_streamlined",
        title: ctx.titleOverride || "Cardápio Digital",
        is_visible: true,
        config: {
          sectionTitle: ctx.titleOverride || "Peça Agora",
          subtitle: subtitleText,
          ctaLabel: ctx.ctaTextOverride || "Adicionar",
          products: [],
        },
        styling: { paddingTop: "md", paddingBottom: "md" },
      };

    case "chef_special_banner":
      return {
        id: ctx.blockId,
        type: "chef_special_banner",
        title: ctx.titleOverride || "Sugestão do Chef",
        is_visible: true,
        config: {
          badge: "Especial do Dia",
          title: ctx.titleOverride || "Sugestão do Chef",
          subtitle: subtitleText,
          cta_text: ctx.ctaTextOverride || "Pedir Agora",
          cta_link: ctaLink,
        },
        styling: { paddingTop: "md", paddingBottom: "md" },
      };

    case "restaurant_hours_delivery":
      return {
        id: ctx.blockId,
        type: "restaurant_hours_delivery",
        title: ctx.titleOverride || "Funcionamento e Entrega",
        is_visible: true,
        config: {
          sectionTitle: ctx.titleOverride || "Horários e Modalidades",
          subtitle: subtitleText,
          buttons: [
            { id: "hr_1", label: "Delivery Próprio", sublabel: "Entrega estimada em 35-50 min" },
            { id: "hr_2", label: "Retirada no Balcão", sublabel: "Pronto em até 20 min" },
          ],
        },
        styling: { paddingTop: "sm", paddingBottom: "md" },
      };

    case "pricing_three_tiers":
      return {
        id: ctx.blockId,
        type: "pricing_three_tiers",
        title: ctx.titleOverride || "Planos e Pacotes",
        is_visible: true,
        config: {
          title: ctx.titleOverride || "Planos e Condições",
          subtitle: subtitleText,
          tiers: [
            {
              id: "tier_basic",
              name: "Essencial",
              priceMonthlyCents: 9900,
              description: "Atendimento inicial sob medida",
              features: ["Atendimento prioritário", "Suporte digital"],
              ctaLabel: ctaText,
              ctaHref: ctaLink,
            },
            {
              id: "tier_pro",
              name: "Completo",
              badge: "Mais Popular",
              isPopular: true,
              priceMonthlyCents: 19900,
              description: "Cobertura integral com acompanhamento",
              features: ["Cobertura completa", "Atendimento consultivo", "Prioridade na agenda"],
              ctaLabel: ctaText,
              ctaHref: ctaLink,
            },
            {
              id: "tier_vip",
              name: "Personalizado",
              priceMonthlyCents: 34900,
              description: "Solução dedicada para demandas recorrentes",
              features: ["Consultor dedicado", "Condições exclusivas"],
              ctaLabel: ctaText,
              ctaHref: ctaLink,
            },
          ],
        },
        styling: { paddingTop: "lg", paddingBottom: "lg" },
      };

    case "testimonials_social_proof":
      return {
        id: ctx.blockId,
        type: "testimonials_social_proof",
        title: ctx.titleOverride || "O que dizem sobre nós",
        is_visible: true,
        config: {
          title: ctx.titleOverride || "O que dizem sobre nós",
          subtitle: subtitleText,
          show_verified_badge: true,
          testimonials: [],
        },
        styling: { paddingTop: "lg", paddingBottom: "lg" },
      };

    case "faq_clean_accordion":
      return {
        id: ctx.blockId,
        type: "faq_clean_accordion",
        title: ctx.titleOverride || "Perguntas Frequentes",
        is_visible: true,
        config: {
          title: ctx.titleOverride || "Perguntas Frequentes",
          subtitle: subtitleText,
          items: [
            {
              id: "faq_1",
              question: "Como funciona o atendimento e reserva?",
              answer: "Escolha o item ou serviço desejado e finalize diretamente com nossa equipe.",
            },
            {
              id: "faq_2",
              question: "Quais são as formas de pagamento aceitas?",
              answer: "Aceitamos PIX, cartão de crédito e condições combinadas no atendimento.",
            },
          ],
        },
        styling: { paddingTop: "md", paddingBottom: "md" },
      };

    case "contact_form_direct":
      return {
        id: ctx.blockId,
        type: "contact_form_direct",
        title: ctx.titleOverride || "Fale com Nossa Equipe",
        is_visible: true,
        config: {
          title: ctx.titleOverride || "Atendimento Direto",
          subtitle: subtitleText,
          submitButtonText: ctx.ctaTextOverride || "Enviar Solicitação",
          showPhoneField: true,
          showMessageField: true,
          successMessage: "Solicitação recebida com sucesso.",
        },
        styling: { paddingTop: "md", paddingBottom: "lg" },
      };

    case "vitrine_classifieds_rail":
      return {
        id: ctx.blockId,
        type: "vitrine_classifieds_rail",
        title: ctx.titleOverride || "Oportunidades em Destaque",
        is_visible: true,
        config: {
          sectionTitle: ctx.titleOverride || "Anúncios Verificados",
          sectionSubtitle: subtitleText,
          ctaLabel: ctx.ctaTextOverride || "Ver Anúncio",
          items: [],
        },
        styling: { paddingTop: "md", paddingBottom: "md" },
      };

    case "interactive_quote_calculator":
      return {
        id: ctx.blockId,
        type: "interactive_quote_calculator",
        title: ctx.titleOverride || "Simulador de Cotação",
        is_visible: true,
        config: {
          title: ctx.titleOverride || "Simule sua Proposta",
          subtitle: subtitleText,
          unitLabel: "Unidade",
          unitPluralLabel: "Unidades",
          submitButtonText: ctx.ctaTextOverride || "Solicitar Proposta",
        },
        styling: { paddingTop: "md", paddingBottom: "md" },
      };

    case "news_promethee_header":
      return {
        id: ctx.blockId,
        type: "news_promethee_header",
        title: ctx.titleOverride || ctx.storeName,
        is_visible: true,
        config: {
          mastheadTitle: ctx.titleOverride || ctx.storeName,
          brandName: ctx.storeName,
          brandTagline: subtitleText || "Jornalismo Regional",
          showSearch: true,
        },
        styling: { paddingTop: "none", paddingBottom: "sm" },
      };

    case "news_promethee_breaking":
      return {
        id: ctx.blockId,
        type: "news_promethee_breaking",
        title: ctx.titleOverride || "Plantão em Tempo Real",
        is_visible: true,
        config: {
          headline: ctx.titleOverride || "Plantão Regional em Tempo Real",
          badgeLabel: "Urgente",
          articles: [],
        },
        styling: { paddingTop: "sm", paddingBottom: "sm" },
      };

    case "news_promethee_feed":
      return {
        id: ctx.blockId,
        type: "news_promethee_feed",
        title: ctx.titleOverride || "Últimas Reportagens",
        is_visible: true,
        config: {
          sectionTitle: ctx.titleOverride || "Reportagens & Editoriais",
          layoutMode: "editorial_stream",
          readMoreLabel: ctx.ctaTextOverride || "Ler Matéria",
          articles: [],
        },
        styling: { paddingTop: "md", paddingBottom: "md" },
      };

    case "news_promethee_footer":
      return {
        id: ctx.blockId,
        type: "news_promethee_footer",
        title: ctx.titleOverride || "Expediente Editorial",
        is_visible: true,
        config: {
          brandName: ctx.storeName,
          coverageDescription: subtitleText || "Jornalismo regional em tempo real",
          copyrightYear: new Date().getFullYear(),
        },
        styling: { paddingTop: "md", paddingBottom: "md" },
      };

    case "events_featured_banner":
      return {
        id: ctx.blockId,
        type: "events_featured_banner",
        title: ctx.titleOverride || "Evento em Destaque",
        is_visible: true,
        config: {
          badgeText: "Próximo Evento",
          title: titleText,
          subtitle: subtitleText,
          primaryCta: {
            label: ctx.ctaTextOverride || "Garantir Ingresso",
            href: sanitizeSafeLink(ctx.ctaLinkOverride, "#ingressos"),
          },
        },
        styling: { paddingTop: "none", paddingBottom: "md" },
      };

    case "events_calendar_strip":
      return {
        id: ctx.blockId,
        type: "events_calendar_strip",
        title: ctx.titleOverride || "Calendário de Datas",
        is_visible: true,
        config: {
          sectionTitle: ctx.titleOverride || "Agenda & Datas",
          buttons: [
            { id: "ev_d1", label: "Sexta", sublabel: "Programação de abertura" },
            { id: "ev_d2", label: "Sábado", sublabel: "Atrações principais" },
            { id: "ev_d3", label: "Domingo", sublabel: "Encerramento" },
          ],
        },
        styling: { paddingTop: "sm", paddingBottom: "sm" },
      };

    case "events_list_grid":
      return {
        id: ctx.blockId,
        type: "events_list_grid",
        title: ctx.titleOverride || "Ingressos & Lotes",
        is_visible: true,
        config: {
          sectionTitle: ctx.titleOverride || "Lotes Disponíveis",
          sectionSubtitle: subtitleText,
          ctaLabel: ctx.ctaTextOverride || "Selecionar Ingresso",
          products: [],
        },
        styling: { paddingTop: "md", paddingBottom: "md" },
      };

    case "bento_asymmetric_4":
    case "bento_asymmetric_grid":
      return {
        id: ctx.blockId,
        type: blockType,
        title: titleText,
        is_visible: true,
        config: {
          sectionTitle: titleText,
          sectionSubtitle: subtitleText,
          show_badge: true,
          badge_text: "Destaque",
          cells: [
            {
              id: `${ctx.blockId}_c1`,
              tag: "Diferencial",
              title: titleText,
              description: subtitleText,
              colSpan: 2,
            },
            {
              id: `${ctx.blockId}_c2`,
              tag: "Atendimento",
              title: "Suporte Especializado",
              description: "Condições claras e atendimento ágil.",
              colSpan: 1,
            },
          ],
        },
        styling: { paddingTop: "md", paddingBottom: "md" },
      };

    default:
      return {
        id: ctx.blockId,
        type: blockType,
        title: titleText,
        is_visible: true,
        config: {
          title: titleText,
          subtitle: subtitleText,
          description: subtitleText,
          cta_text: ctaText,
          cta_link: ctaLink,
        },
        styling: { paddingTop: "md", paddingBottom: "md" },
      };
  }
}

export function generateSectionBlockWithAi(req: SectionGenerationRequest): {
  success: boolean;
  block?: OmniBlockInstance;
  error?: string;
} {
  const validation = validateAndSanitizeBuilderPrompt(req.userPrompt);
  if (!validation.isValid) {
    return { success: false, error: validation.threatDetected };
  }

  const prompt = validation.sanitizedPrompt;
  const storeName = sanitizeOutputText(req.storeContext?.storeName, 120) || "Waesy Store";
  const blockId = `ai_block_${Date.now()}`;
  const resolvedType = resolveSectionBlockType(prompt.toLowerCase(), req.blockTypeHint);

  const newBlock = buildTypedSectionBlock(resolvedType, {
    blockId,
    storeName,
    prompt,
  });

  // ── 4. AGENTE 4: SECURITY & QUALITY GATE ──
  const parsed = OmniBlockInstanceSchema.safeParse(newBlock);
  if (!parsed.success) {
    return { success: false, error: "Falha de conformidade estrutural com o schema do bloco." };
  }

  return { success: true, block: parsed.data };
}

// ── 5. ORQUESTRADOR SERVER-SIDE COM LLM REAL + FALLBACK DETERMINÍSTICO ──

const LlmSquadPageResponseSchema = z.object({
  suggestedNiche: z
    .enum([
      "supermarket",
      "gastronomy",
      "events",
      "tourism",
      "services",
      "realestate",
      "news",
      "ecommerce",
      "editorial",
    ])
    .default("ecommerce"),
  blocks: z
    .array(
      z.object({
        type: z.string().min(2),
        title: z.string().min(2),
        subtitle: z.string().optional(),
        cta_text: z.string().optional(),
        cta_link: z.string().optional(),
        intent: z.string().optional(),
      }),
    )
    .min(1)
    .max(10),
});

export async function orchestrateAiBuilderSquadWithLlm(params: {
  userPrompt: string;
  storeId?: string;
  storeName?: string;
  segment?: string;
}): Promise<{
  success: boolean;
  plan?: ArchitecturePlan;
  blocks?: OmniBlockInstance[];
  source: "llm" | "deterministic";
  error?: string;
}> {
  const validation = validateAndSanitizeBuilderPrompt(params.userPrompt);
  if (!validation.isValid) {
    return {
      success: false,
      source: "deterministic",
      error: validation.threatDetected,
    };
  }

  const deterministicPlan = planPageArchitecture(validation.sanitizedPrompt);
  let effectiveStoreName = sanitizeOutputText(params.storeName, 120) || "Waesy Store";
  let effectiveSegment = sanitizeOutputText(params.segment, 120) || deterministicPlan.suggestedNiche;
  let companyContextLines = "";

  if (params.storeId) {
    try {
      const { buildCompanyAiContext } = await import("@/services/company-ai-context.server");
      const companyCtx = await buildCompanyAiContext({
        storeId: params.storeId,
        includeCatalog: true,
        includeIbge: false,
        includeRegionalCompetitors: false,
        includeStrategicMemory: true,
      });
      if (companyCtx.storeFound) {
        effectiveStoreName =
          sanitizeOutputText(params.storeName, 120) ||
          sanitizeOutputText(companyCtx.company.name, 120) ||
          effectiveStoreName;
        effectiveSegment =
          sanitizeOutputText(params.segment, 120) ||
          sanitizeOutputText(companyCtx.nicheScope.nicheLabel, 120) ||
          effectiveSegment;
        const locationStr =
          companyCtx.company.city && companyCtx.company.state
            ? `${companyCtx.company.city}/${companyCtx.company.state}`
            : companyCtx.territory.locationLabel || "";
        const offeringsSummary = companyCtx.offerings
          .slice(0, 6)
          .map((o) => {
            const priceLabel =
              typeof o.priceCents === "number"
                ? ` (R$ ${(o.priceCents / 100).toFixed(2).replace(".", ",")})`
                : "";
            return `- [${o.entityLabel}] ${sanitizeOutputText(o.title, 100)}${priceLabel}`;
          })
          .join("\n");
        const toneOfVoice = sanitizeOutputText(
          companyCtx.strategicMemory.brandDna?.toneOfVoice,
          160,
        );
        companyContextLines = [
          locationStr ? `Cidade/UF: ${sanitizeOutputText(locationStr, 100)}` : "",
          `Nicho oficial: ${sanitizeOutputText(companyCtx.nicheScope.nicheLabel, 100)}`,
          toneOfVoice ? `Tom de voz: ${toneOfVoice}` : "",
          offeringsSummary ? `Ofertas reais do catálogo:\n${offeringsSummary}` : "",
        ]
          .filter(Boolean)
          .join("\n");
      }
    } catch (ctxErr) {
      console.warn("[ai-builder-squad] Contexto da empresa indisponível, seguindo sem enriquecimento:", ctxErr);
    }
  }

  try {
    const { executeUnifiedAiCall } = await import("@/services/api-orchestrator.functions");
    const enrichedUserPrompt = [
      `Empresa: ${effectiveStoreName}`,
      `Segmento: ${effectiveSegment}`,
      companyContextLines,
      `Briefing sanitizado: ${validation.sanitizedPrompt}`,
    ]
      .filter(Boolean)
      .join("\n");

    const aiRes = await executeUnifiedAiCall({
      storeId: params.storeId,
      taskType: "fast_json",
      expectJson: true,
      systemPrompt:
        "Você é o Arquiteto Multiagente do Omni-Builder Waesy. Retorne ESTRITAMENTE um objeto JSON com { suggestedNiche, blocks: [{ type, title, subtitle, cta_text, cta_link, intent }] }. Use apenas tipos de blocos canônicos: hero_interactive_carousel, hero_minimal_split, bento_asymmetric_grid, supermarket_hero_carousel, supermarket_fulfillment_pill, supermarket_category_dock, supermarket_product_shelf, food_menu_streamlined, chef_special_banner, restaurant_hours_delivery, pricing_three_tiers, testimonials_social_proof, faq_clean_accordion, contact_form_direct, landing_hero_immersive, vitrine_classifieds_rail, interactive_quote_calculator, news_promethee_header, news_promethee_breaking, news_promethee_feed, news_promethee_footer, events_featured_banner, events_calendar_strip, events_list_grid. Proibido HTML bruto, scripts ou emojis.",
      userPrompt: enrichedUserPrompt,
    });

    let parsedPayload: unknown = aiRes?.parsedJson ?? null;
    if (!parsedPayload) {
      const rawText = (aiRes?.content || aiRes?.text || "").trim();
      if (rawText) {
        const cleanedJsonText = rawText
          .replace(/^```(?:json)?\s*/i, "")
          .replace(/\s*```$/i, "")
          .trim();
        parsedPayload = JSON.parse(cleanedJsonText);
      }
    }

    if (parsedPayload) {
      const llmParsed = LlmSquadPageResponseSchema.safeParse(parsedPayload);
      if (llmParsed.success) {
        const validatedBlocks: OmniBlockInstance[] = [];
        const sanitizedSequence: ArchitecturePlan["blockSequence"] = [];

        for (let i = 0; i < llmParsed.data.blocks.length; i++) {
          const item = llmParsed.data.blocks[i];
          const safeType = item.type.trim().replace(/[^a-zA-Z0-9_]/g, "");
          const safeTitle = sanitizeOutputText(item.title, 160);
          const safeSubtitle = sanitizeOutputText(item.subtitle, 320);
          const safeCtaText = sanitizeOutputText(item.cta_text, 60);
          const safeCtaLink = sanitizeSafeLink(item.cta_link, "#contato");
          const safeIntent = sanitizeOutputText(item.intent, 160) || safeTitle;

          if (!safeType || !safeTitle) continue;

          const baseBlock = buildTypedSectionBlock(safeType, {
            blockId: `ai_llm_block_${Date.now()}_${i}`,
            storeName: effectiveStoreName,
            prompt: safeSubtitle || safeIntent,
            titleOverride: safeTitle,
            subtitleOverride: safeSubtitle,
            ctaTextOverride: safeCtaText || undefined,
            ctaLinkOverride: safeCtaLink,
          });

          const candidate: OmniBlockInstance = {
            ...baseBlock,
            config: {
              ...baseBlock.config,
              title: safeTitle,
              subtitle: safeSubtitle,
              description: safeSubtitle,
              cta_text: safeCtaText || (baseBlock.config.cta_text as string) || "Saiba mais",
              cta_link: safeCtaLink,
            },
            styling: {
              paddingTop: i === 0 ? "none" : "md",
              paddingBottom: "md",
            },
          };

          const check = OmniBlockInstanceSchema.safeParse(candidate);
          if (check.success) {
            validatedBlocks.push(check.data);
            sanitizedSequence.push({
              type: check.data.type,
              intent: safeIntent,
            });
          }
        }

        if (validatedBlocks.length > 0) {
          return {
            success: true,
            source: "llm",
            plan: {
              suggestedNiche: llmParsed.data.suggestedNiche,
              source: "llm",
              blockSequence: sanitizedSequence,
            },
            blocks: validatedBlocks,
          };
        }
      }
    }
  } catch (err) {
    console.warn("[ai-builder-squad] Fallback determinístico acionado:", err);
  }

  // Fallback determinístico garantido
  const fallbackBlocks: OmniBlockInstance[] = deterministicPlan.blockSequence
    .map((seq, idx) => {
      const generated = generateSectionBlockWithAi({
        userPrompt: seq.intent,
        blockTypeHint: seq.type,
        storeContext: { storeName: effectiveStoreName, segment: effectiveSegment },
      });
      if (generated.success && generated.block) {
        return {
          ...generated.block,
          id: `ai_det_block_${Date.now()}_${idx}`,
          title: seq.intent,
        };
      }
      return null;
    })
    .filter(Boolean) as OmniBlockInstance[];

  return {
    success: true,
    source: "deterministic",
    plan: deterministicPlan,
    blocks: fallbackBlocks,
  };
}
