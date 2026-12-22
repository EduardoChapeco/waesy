/**
 * ai-sdr.functions.ts — Funções de IA para Classificados
 *
 * 1. createListingWithAI   — Pré-preenche anúncio a partir de texto livre (integrado ao pool)
 * 2. chatWithSDR           — Agente SDR com regras estritas de negociação e anti-injection
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity } from "@/lib/server-access";
import { sanitizeForAI } from "@/lib/ai/prompt-sanitizer";
import { getNextActiveKey, executeUnifiedAiCall } from "@/services/api-orchestrator.functions";
import { getAiPersonaContextInternal } from "@/services/ai-persona.functions";
import { buildOperationalStoreAiBrief } from "@/services/store-knowledge.server";
import { buildVisualBlocksForSdrContext } from "@/lib/ai/visual-blocks";
import { assertStoreEntitlement } from "@/lib/architecture/module-plan-governance";
import { resolveUnifiedNicheId } from "@/lib/niches/niche-ssot";

export function buildAdaptiveSpinQuestionsForNiche(nicheRaw?: string | null): {
  spinExamples: string;
  closingCallout: string;
  complementaryLabel: string;
} {
  const nicheId = resolveUnifiedNicheId(nicheRaw || "generic");
  switch (nicheId) {
    case "tourism":
      return {
        spinExamples: '"Quantas pessoas vão viajar?", "Já possui datas previstas?"',
        closingCallout: "Reservar / Solicitar Cotação",
        complementaryLabel: "roteiros ou experiências complementares",
      };
    case "gastronomy":
    case "market_perishables":
      return {
        spinExamples: '"Prefere entrega ou retirada no local?", "Deseja adicionar bebida ou observação no preparo?"',
        closingCallout: "Adicionar ao Pedido / Finalizar",
        complementaryLabel: "acompanhamentos ou bebidas do cardápio",
      };
    case "healthcare":
    case "dental":
    case "aesthetics_clinic":
    case "psychology":
    case "beauty_salon":
    case "barbershop":
    case "vet_petshop":
      return {
        spinExamples: '"Qual período do dia fica melhor na sua rotina?", "É sua primeira avaliação conosco?"',
        closingCallout: "Agendar Horário",
        complementaryLabel: "procedimentos ou cuidados complementares",
      };
    case "real_estate":
      return {
        spinExamples: '"Busca para moradia ou investimento?", "Prefere agendar visita presencial ou simular financiamento?"',
        closingCallout: "Agendar Visita / Enviar Proposta",
        complementaryLabel: "imóveis semelhantes no portfólio",
      };
    case "automotive":
      return {
        spinExamples: '"Avalia colocar veículo na troca?", "Prefere simular financiamento ou agendar test-drive?"',
        closingCallout: "Simular / Agendar Visita",
        complementaryLabel: "veículos ou serviços automotivos da loja",
      };
    case "services":
    case "law_firm":
    case "accounting":
      return {
        spinExamples: '"Qual é o prazo ideal para atendermos sua demanda?", "Podemos alinhar o escopo para orçamento?"',
        closingCallout: "Solicitar Orçamento / Agendar",
        complementaryLabel: "serviços especializados relacionados",
      };
    case "education":
    case "events":
    case "organizations":
      return {
        spinExamples: '"Prefere turma presencial ou online?", "Quantas vagas ou ingressos você precisa?"',
        closingCallout: "Garantir Vaga / Inscrição",
        complementaryLabel: "cursos ou eventos relacionados",
      };
    case "retail":
    case "pharmacy":
    case "generic":
    default:
      return {
        spinExamples: '"Qual variação ou quantidade você procura?", "Prefere entrega rápida ou retirada na loja?"',
        closingCallout: "Comprar / Adicionar à Sacola",
        complementaryLabel: "produtos complementares da loja",
      };
  }
}

// ─── Schema do Anúncio Pré-preenchido (Omni-Extractor V121) ─────────────────
const AIClassifiedSchema = z.object({
  category: z.enum([
    "sale",
    "vehicle",
    "real_estate",
    "service",
    "job",
    "travel",
    "equipment",
    "donation",
  ]).default("sale").describe("Categoria base estrutural do anúncio."),
  niche: z.string().default("desapego").describe("O id do nicho (ex: desapego, imovel, veiculo, digital)."),
  subcategory: z.string().optional().describe("Subcategoria opcional."),
  title: z.string().default("Anúncio sem título").describe("Título otimizado para o anúncio."),
  content: z.string().optional().default("").describe("Descrição clara e bem estruturada."),
  description: z.string().optional().default("").describe("Descrição alternativa."),
  price_cents: z.number().nullable().optional().default(null).describe("Preço estimado em centavos, ou null se indefinido."),
  location: z.string().optional().default("").describe("Bairro, cidade ou região inferida do anúncio."),
  location_data: z.object({
    city: z.string().optional().default(""),
    state: z.string().length(2).optional(),
    neighborhood: z.string().optional(),
    postal_code: z.string().optional(),
  }).optional().default({}),
  delivery_type: z.enum(["pickup", "shipping", "hand_delivery", "online", "negotiable"]).default("pickup").describe("Modalidade logística inferida."),
  shipping_mode: z.enum(["pickup", "local_delivery", "shipping", "both", "not_applicable"]).default("both"),
  stock_quantity: z.number().int().min(0).optional().default(1),
  brand: z.string().optional().default(""),
  condition: z.string().optional().default(""),
  inclusions: z.array(z.string()).default([]),
  exclusions: z.array(z.string()).default([]),
  cancellation_policy: z.string().optional().default(""),
  payment_config: z.object({
    accepts_pix: z.boolean().default(true),
    pix_discount_percent: z.number().min(0).max(50).default(0),
    accepts_card: z.boolean().default(true),
    max_installments: z.number().int().min(1).max(24).default(12),
    fee_free_installments: z.number().int().min(1).max(24).default(6),
    accepts_cash: z.boolean().default(false),
    accepts_trade: z.boolean().default(false),
  }).default({
    accepts_pix: true,
    pix_discount_percent: 0,
    accepts_card: true,
    max_installments: 12,
    fee_free_installments: 6,
    accepts_cash: false,
    accepts_trade: false,
  }),
  seo_meta_tags: z.array(z.string()).default([]).describe("Tags de indexação e busca SEO."),
  search_tags: z.array(z.string()).default([]).describe("Palavras-chave de busca interna."),
  attributes: z.record(z.any()).optional().default({}).describe("Atributos extras baseados no texto."),
}).transform((val) => ({
  ...val,
  content: val.content || val.description || "",
  description: val.description || val.content || "",
  attributes: {
    ...val.attributes,
    ...(val.brand ? { brand: val.brand } : {}),
    ...(val.condition ? { condition: val.condition } : {}),
    location: val.location_data,
    city: val.location_data.city,
    state: val.location_data.state,
    neighborhood: val.location_data.neighborhood,
    shipping_mode: val.shipping_mode,
    delivery_mode: val.shipping_mode,
    stock_quantity: val.stock_quantity,
    stock_limit: val.stock_quantity,
    inclusions: val.inclusions,
    exclusions: val.exclusions,
    payment_config: val.payment_config,
    payment_rules: val.payment_config,
    pix_discount_percent: val.payment_config.pix_discount_percent,
    max_installments: val.payment_config.max_installments,
    accepted_payment_methods: [
      ...(val.payment_config.accepts_pix ? ["pix"] : []),
      ...(val.payment_config.accepts_card ? ["cartao_credito"] : []),
      ...(val.payment_config.accepts_cash ? ["dinheiro"] : []),
      ...(val.payment_config.accepts_trade ? ["permuta"] : []),
    ],
    installments_available: val.payment_config.accepts_card,
    condition: val.condition,
    accepts_financing: val.payment_config.accepts_card,
    location_name: val.location || val.location_data.city || val.location_data.neighborhood || "",
    seo_meta_tags: val.seo_meta_tags,
    search_tags: val.search_tags,
  },
}));

// ─── Fallback heurístico estruturado (sem IA) ────────────────────────────────
export function parsePromptFallback(rawPrompt: string) {
  const prompt = rawPrompt.trim();
  const lower = prompt.toLowerCase();
  let category: "sale" | "vehicle" | "real_estate" | "service" | "job" | "travel" | "equipment" | "donation" = "sale";
  let niche = "desapego";

  if (/(carro|moto|ve[ií]culo|caminh[aã]o|km\b|manual|autom[aá]tico|flex|gasolina|honda|toyota|fiat|chevrolet|volkswagen|yamaha)/i.test(lower)) {
    category = "vehicle"; niche = "veiculo";
  } else if (/(apto|apartamento|casa|terreno|im[oó]vel|aluguel|temporada|kitnet|sobrado|quarto|su[ií]te)/i.test(lower)) {
    category = "real_estate"; niche = /(temporada|di[aá]ria)/i.test(lower) ? "hospedagem" : "imovel";
  } else if (/(servi[cç]o|reparo|conserto|manuten[cç][aã]o|pintor|eletricista|diarista|frete|aula|consultoria)/i.test(lower)) {
    category = "service"; niche = "servico";
  } else if (/(vaga|emprego|contrata-se|contratando|est[aá]gio|desenvolvedor|vendedor|atendente)/i.test(lower)) {
    category = "job"; niche = "vaga";
  } else if (/(viagem|pacote|hotel|resort|passagem|turismo|passeio|excurs[aã]o)/i.test(lower)) {
    category = "travel"; niche = "viagem";
  } else if (/(doa[cç][aã]o|doar|gr[aá]tis|de\s+gra[cç]a)/i.test(lower)) {
    category = "donation"; niche = "doacao";
  } else if (/(curso|ebook|template|c[oó]digo|software|mentoria)/i.test(lower)) {
    category = "sale"; niche = "digital";
  }

  let price_cents: number | null = null;
  const priceMatch = prompt.match(/(?:r\$\s*|por\s+r\$\s*|valor\s*:?\s*)(\d{1,3}(?:\.\d{3})*(?:,\d{2})?|\d+(?:,\d{2})?)/i)
    || prompt.match(/(?<![A-Za-zÀ-ÿ])(\d{1,3}(?:\.\d{3})*(?:,\d{2})?|\d+(?:,\d{2})?)(?![A-Za-zÀ-ÿ])/i);
  if (priceMatch && !/(iphone|ano|\d{4}\b)/i.test(priceMatch[0])) {
    const rawVal = priceMatch[1].replace(/\./g, "").replace(",", ".");
    const parsed = parseFloat(rawVal);
    if (!isNaN(parsed)) price_cents = Math.round(parsed * 100);
  }

  // Extração de localização inferida
  let location = "";
  const locMatch = prompt.match(/(?:moro no|moro em|bairro|no centro|em|na regi[aã]o d[eoa])\s+([a-zA-ZÀ-ÿ\s]{3,25})(?:,|\.|\be\b|$)/i);
  if (locMatch && locMatch[1]) {
    location = locMatch[1].trim();
  }

  // Extração de logística inferida
  let delivery_type: "pickup" | "shipping" | "hand_delivery" | "online" | "negotiable" = "pickup";
  if (/entrego em m[aã]os|em m[aã]os/i.test(lower)) {
    delivery_type = "hand_delivery";
  } else if (/envio|correios|sedex|frete/i.test(lower)) {
    delivery_type = "shipping";
  } else if (/online|download|acesso imediato|digital/i.test(lower)) {
    delivery_type = "online";
  } else if (/retirada|retirar|buscar/i.test(lower)) {
    delivery_type = "pickup";
  }

  let title = prompt;
  if (priceMatch) title = title.replace(priceMatch[0], "").trim();
  title = title.replace(/^(quero\s+vender|vendo|vende-se|anuncio|anunciar|procuro|ofere[cç]o)\s+/i, "");
  title = title.charAt(0).toUpperCase() + title.slice(1);
  if (title.length > 70) title = title.slice(0, 67) + "...";

  const search_tags = prompt
    .toLowerCase()
    .replace(/[^\w\sà-ÿ]/gi, "")
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 6);

  return {
    category,
    niche,
    title,
    content: prompt,
    description: prompt,
    price_cents,
    location,
    location_data: { city: location, state: undefined, neighborhood: undefined },
    delivery_type,
    shipping_mode: delivery_type === "shipping" ? "shipping" : delivery_type === "online" ? "not_applicable" : delivery_type === "hand_delivery" ? "local_delivery" : "pickup",
    stock_quantity: 1,
    brand: "",
    condition: "",
    inclusions: [],
    exclusions: [],
    cancellation_policy: "Negociação direta com o anunciante",
    payment_config: {
      accepts_pix: true,
      pix_discount_percent: 0,
      accepts_card: true,
      max_installments: 12,
      fee_free_installments: 6,
      accepts_cash: false,
      accepts_trade: false,
    },
    seo_meta_tags: search_tags,
    search_tags,
    attributes: {},
  };
}

// ─── [REQ-1] Criar Anúncio com IA — Integrado ao Pool ──────────────────────────
export const createListingWithAI = createServerFn({ method: "POST" })
  .validator(
    z.union([
      z.object({ prompt: z.string().min(3).max(250) }),
      z.object({ data: z.object({ prompt: z.string().min(3).max(250) }) }).transform((v) => v.data),
    ])
  )
  .handler(async (ctx) => {
    const rawPrompt = typeof ctx.data === "object" && "prompt" in ctx.data
      ? (ctx.data as any).prompt
      : String(ctx.data || "");

    if (!rawPrompt.trim()) {
      throw new Error("O texto descritivo do anúncio é obrigatório.");
    }

    // Sanitiza o input antes de enviar à IA
    const sanitizedPrompt = sanitizeForAI(rawPrompt, 250);

    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) {
      throw new Error("Unauthorized: Faça login para usar o assistente de criação de anúncios com IA.");
    }

    const systemPrompt = `Você é o Omni-Extractor de IA da plataforma Waesy.
O usuário enviará uma frase dizendo o que deseja anunciar (ex: "Vendo PS5 semi novo por 3000 reais, moro no centro e entrego em mãos").
Extraia e infira TODAS as dimensões estruturadas: categoria, nicho, subcategoria, título, descrição, preço em centavos, localização estruturada, logística, estoque, pagamentos, inclusões, exclusões, atributos específicos do nicho e tags de SEO/busca.

Regras de Nicho e Categoria:
- "niche" DEVE ser OBRIGATORIAMENTE um destes valores canônicos:
  * "desapego": roupas, celulares, computadores, videogames, eletrônicos, móveis, eletrodomésticos. (category: "sale")
  * "veiculo": carros, motos, barcos, utilitários, peças. (category: "vehicle")
  * "imovel": casas, apartamentos, terrenos, salas comerciais. (category: "real_estate")
  * "hospedagem": chalés, diárias, pousadas, casas de temporada. (category: "real_estate")
  * "servico": prestadores de serviço, autônomos, assistências, fretes. (category: "service")
  * "vaga": vagas de emprego, estágios e contratações. (category: "job")
  * "viagem": pacotes de turismo, passagens, excursões. (category: "travel")
  * "equipamento": máquinas industriais, equipamentos pesados e agro. (category: "equipment")
  * "digital": infoprodutos, cursos, e-books, softwares, templates. (category: "sale")
  * "doacao": itens gratuitos e desapego solidário. (category: "donation")
  * "negocios": repasse de ponto comercial, venda de empresas ou cotas. (category: "sale")

Regras de Logística ("delivery_type"):
- "pickup": retirada no local
- "shipping": envio por correios/transportadora
- "hand_delivery": entrega em mãos na região
- "online": entrega digital/remota
- "negotiable": a combinar

Retorne APENAS UM JSON VÁLIDO:
{
  "category": "sale",
  "niche": "desapego",
  "subcategory": "games_consoles",
  "title": "PlayStation 5 825GB Semi Novo com Controle",
  "description": "PlayStation 5 semi novo em excelente estado...",
  "price_cents": 300000,
  "location": "Centro",
  "location_data": { "city": "Chapecó", "state": "SC", "neighborhood": "Centro" },
  "delivery_type": "hand_delivery",
  "shipping_mode": "local_delivery",
  "stock_quantity": 1,
  "brand": "Sony",
  "condition": "semi_novo",
  "inclusions": ["Controle original"],
  "exclusions": [],
  "cancellation_policy": "A combinar",
  "payment_config": { "accepts_pix": true, "pix_discount_percent": 0, "accepts_card": true, "max_installments": 12, "fee_free_installments": 6, "accepts_cash": false, "accepts_trade": false },
  "seo_meta_tags": ["ps5", "playstation 5", "games", "sony", "videogame"],
  "search_tags": ["ps5", "console", "seminovo", "videogame"],
  "attributes": {}
}
Sem blocos markdown adicionais. Apenas o JSON puro.`;

    try {
      const response = await executeUnifiedAiCall({
        systemPrompt,
        userPrompt: sanitizedPrompt,
        responseFormat: "json_object",
        maxTokens: 600,
        temperature: 0.2,
      });
      const parsedData = response.parsedJson || JSON.parse(response.content);

      // Normalização defensiva caso o modelo use nomes alternativos
      if (!parsedData.content && (parsedData.description || parsedData.descricao)) {
        parsedData.content = parsedData.description || parsedData.descricao;
      }
      if (!parsedData.title && parsedData.titulo) {
        parsedData.title = parsedData.titulo;
      }
      if (parsedData.price_cents === undefined && parsedData.price !== undefined) {
        const num = typeof parsedData.price === "number" ? parsedData.price : parseFloat(String(parsedData.price).replace(/[^\d.,]/g, "").replace(",", "."));
        if (!isNaN(num)) {
          parsedData.price_cents = Math.round(num < 1000 ? num * 100 : num);
        }
      }

      const DESAPEGO_SUBS = ["celulares", "computadores", "moveis", "eletrodomesticos", "moda_brecho", "tenis_calcados", "joias_relogios", "eletronicos", "games_consoles", "instrumentos", "esportes_fitness", "bebes_criancas", "ferramentas", "outros"];
      if (DESAPEGO_SUBS.includes(parsedData.niche)) {
        parsedData.subcategory = parsedData.niche;
        parsedData.niche = "desapego";
        parsedData.category = "sale";
      }

      const validatedData = AIClassifiedSchema.parse(parsedData);
      return { success: true, listing: validatedData };
    } catch (e: any) {
      console.warn("[ai-sdr] Extração não concluída; nenhum anúncio sintético será retornado:", e?.message);
      return { success: false, error: "A IA não conseguiu estruturar o anúncio. Revise a conexão e tente novamente." };
    }
  });

// ─── [REQ-2][REQ-6][REQ-7][REQ-19][REQ-20] Chat SDR Polimórfico (Produto / Classificado / Loja) ────────
export const chatWithSDR = createServerFn({ method: "POST" })
  .validator(z.object({
    classifiedId: z.string().uuid().optional(),
    productId: z.string().uuid().optional(),
    storeId: z.string().uuid().optional(),
    messages: z.array(z.object({
      role: z.enum(["user", "assistant"]),
      content: z.string().max(2000),
    })).max(50),
    sessionId: z.string().optional(),
  }))
  .handler(async (ctx) => {
    const { classifiedId, productId, storeId, messages, sessionId } = ctx.data;
    if (!classifiedId && !productId && !storeId) {
      throw new Error("Identificador do item ou loja não informado.");
    }
    const db = getServerClient();

    let userId: string | null = null;
    try {
      const identity = await getServerIdentity();
      userId = identity.id || null;
    } catch { /* visitante anônimo */ }

    let itemTitle = "";
    let basePriceCents = 0;
    let itemNiche = "geral";
    let itemDescription = "";
    let isPickupOnly = false;
    let maxDiscountPct = 0;
    let storeData: any = null;
    let targetStoreId: string | null = null;
    let customAiInstructions = "";
    let isDonationListing = false;
    let isTravel = false;
    let itemImages: unknown[] = [];
    let itemAddress: string | null = null;
    let itemCity: string | null = null;
    let itemState: string | null = null;
    let itemLat: number | null = null;
    let itemLng: number | null = null;

    // 1. Resolução polimórfica da entidade (Produto Workspace Pro, Classificado ou Loja)
    if (productId) {
      const { data: prod, error } = await db
        .from("products")
        .select(`
          id, title, description, short_description, price_cents, compare_at_cents,
          attributes, is_physical, store_id,
          product_media(url, sort_order),
          store:stores (id, name, slug, phone, address, city, state, logo_url, cover_url:banner_url, payment_instructions, primary_niche_id, ai_knowledge_base, ai_sales_agent_enabled, settings, plan_tier, subscription_status, vertical_sku, enabled_modules, quota_overrides)
        `)
        .eq("id", productId)
        .maybeSingle();

      if (error || !prod) throw new Error("Produto não encontrado.");
      storeData = Array.isArray(prod.store) ? prod.store[0] : prod.store;
      targetStoreId = prod.store_id || null;
      itemTitle = prod.title;
      basePriceCents = prod.price_cents || 0;
      itemDescription = prod.description || prod.short_description || "";
      itemImages = Array.isArray((prod as any).product_media)
        ? [...(prod as any).product_media]
            .sort((a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0))
            .map((m: any) => m.url)
            .filter(Boolean)
        : [];
      const storeSettings = storeData?.settings || {};
      itemNiche = (storeData as any)?.primary_niche_id || storeSettings.niche || storeSettings.segment || "generic";
      isTravel = Boolean(
        resolveUnifiedNicheId(itemNiche) === "tourism" ||
        itemTitle.toLowerCase().includes("resort") ||
        itemTitle.toLowerCase().includes("viagem") ||
        prod.attributes?.travel
      );
      isPickupOnly = false;
      customAiInstructions = storeSettings.ai_instructions || "";
    } else if (classifiedId) {
      const { data: classified, error } = await db
        .from("classifieds")
        .select(`
          id, title, content, price_cents, category, sub_category, deal_type, attributes,
          images, location_lat, location_lng, location_name, location_text, city, state, neighborhood,
          ai_agent_enabled, ai_instructions, max_discount_pct,
          delivery_type, contact_whatsapp, store_id,
          store:stores (id, name, slug, phone, address, city, state, logo_url, cover_url:banner_url, payment_instructions, primary_niche_id, ai_knowledge_base, ai_sales_agent_enabled, settings, plan_tier, subscription_status, vertical_sku, enabled_modules, quota_overrides)
        `)
        .eq("id", classifiedId)
        .maybeSingle();

      if (error || !classified) throw new Error("Anúncio não encontrado.");
      storeData = Array.isArray(classified.store) ? classified.store[0] : classified.store;
      targetStoreId = classified.store_id || null;
      itemTitle = classified.title;
      basePriceCents = classified.price_cents || 0;
      itemDescription = classified.content || "";
      itemImages = Array.isArray((classified as any).images) ? (classified as any).images : [];
      itemCity = typeof (classified as any).city === "string" ? (classified as any).city : null;
      itemState = typeof (classified as any).state === "string" ? (classified as any).state : null;
      itemAddress =
        typeof (classified as any).location_text === "string"
          ? (classified as any).location_text
          : typeof (classified as any).location_name === "string"
            ? (classified as any).location_name
            : typeof (classified as any).neighborhood === "string"
              ? (classified as any).neighborhood
              : null;
      itemLat = typeof (classified as any).location_lat === "number" ? (classified as any).location_lat : null;
      itemLng = typeof (classified as any).location_lng === "number" ? (classified as any).location_lng : null;
      itemNiche =
        (classified.attributes as any)?.niche ||
        (storeData as any)?.primary_niche_id ||
        classified.sub_category ||
        classified.category ||
        "generic";
      isTravel = Boolean(
        resolveUnifiedNicheId(itemNiche) === "tourism" ||
        itemNiche === "viagem" ||
        itemNiche === "turismo" ||
        itemTitle.toLowerCase().includes("pacote") ||
        itemTitle.toLowerCase().includes("resort")
      );
      isPickupOnly = classified.delivery_type === "pickup" || classified.delivery_type === "local_pickup";
      maxDiscountPct = classified.max_discount_pct ?? 0;
      customAiInstructions = classified.ai_instructions || "";
      isDonationListing = classified.deal_type === "doacao" || classified.category === "donation" || basePriceCents === 0;
    } else if (storeId) {
      const { data: store, error } = await db
        .from("stores")
        .select("id, name, slug, phone, address, city, state, logo_url, cover_url:banner_url, payment_instructions, primary_niche_id, ai_knowledge_base, ai_sales_agent_enabled, settings, description, plan_tier, subscription_status, vertical_sku, enabled_modules, quota_overrides")
        .eq("id", storeId)
        .maybeSingle();

      if (error || !store) throw new Error("Loja não encontrada.");
      storeData = store;
      targetStoreId = store.id;
      itemTitle = `Atendimento da Empresa ${store.name}`;
      basePriceCents = 0;
      itemDescription = store.description || "";
      const storeSettings = store.settings || {};
      itemNiche = (store as any).primary_niche_id || storeSettings.niche || storeSettings.segment || "generic";
      isTravel = resolveUnifiedNicheId(itemNiche) === "tourism";
    }

    if (targetStoreId && storeData) {
      const monthStart = new Date();
      monthStart.setUTCDate(1);
      monthStart.setUTCHours(0, 0, 0, 0);
      const { count: aiCallsThisMonth } = await db
        .from("sdr_chat_sessions")
        .select("id", { count: "exact", head: true })
        .eq("store_id", targetStoreId)
        .gte("updated_at", monthStart.toISOString());

      assertStoreEntitlement(storeData, {
        resourceQuota: {
          resource: "ai_calls",
          currentCount: aiCallsThisMonth || 0,
          increment: 1,
        },
      });
    }

    // Buscar produtos complementares da loja para cross-selling no SDR
    let complementaryProducts: Array<{
      id?: string;
      title: string;
      price_cents: number;
      slug?: string;
      category?: string;
      description?: string;
      images?: unknown[];
    }> = [];
    if (targetStoreId) {
      try {
        const { data: prods } = await db
          .from("products")
          .select("id, title, price_cents, slug, category, description, images")
          .eq("store_id", targetStoreId)
          .in("status", ["published", "active"])
          .limit(6);
        if (prods && prods.length > 0) {
          complementaryProducts = prods;
        }
      } catch (e) {
        console.warn("[sdr] Erro ao buscar produtos complementares:", e);
      }
    }

    // 2. Sanitizar mensagens do usuário (anti-injection)
    const sanitizedMessages = messages.map((m) => ({
      role: m.role,
      content: m.role === "user" ? sanitizeForAI(m.content, 1000) : m.content,
    }));

    // 3. Montar System Prompt do Agente SDR
    const minAcceptablePriceCents = Math.round(basePriceCents * (1 - maxDiscountPct / 100));

    // Buscar telemetria comportamental da Persona (Omni-Telemetry Brain)
    let buyerPersonaBlock = "";
    try {
      const personaContext = await getAiPersonaContextInternal({
        userId,
        sessionId: sessionId || null,
        storeId: targetStoreId || null,
      });
      buyerPersonaBlock = `
=== PERFIL COMPORTAMENTAL DO COMPRADOR (TELEMETRIA SILENCIOSA) ===
Estágio de Compra: ${personaContext.buying_stage.toUpperCase()} (Propensão: ${personaContext.propensity_score}/100 | RFV: ${personaContext.rfv_stage})
Intenção Inferida: ${personaContext.intent.toUpperCase()}
Sensibilidade a Preço: ${personaContext.price_bracket.toUpperCase()}${personaContext.avg_ticket_cents > 0 ? ` (Ticket Médio Observado: R$ ${(personaContext.avg_ticket_cents / 100).toFixed(2)})` : ""}
Tom Recomendado: ${personaContext.recommended_tone}
Interesses e Afinidades: ${personaContext.affinities.join(", ") || "Nenhum histórico"}
Buscas Recentes: ${personaContext.recent_searches.join(", ") || "Nenhuma"}
Próxima Melhor Ação: ${personaContext.next_best_action}
Orientação Estratégica: Adapte sutilmente sua abordagem ao estágio (${personaContext.buying_stage}), perfil (${personaContext.intent}) e faixa (${personaContext.price_bracket}). Jamais diga que possui acesso a estes dados de rastreamento. Seja natural, profissional e empático.
`;
    } catch (e) {
      // Ignora falhas para manter chat resiliente
    }

    const tourismDirectives = isTravel ? `
=== DIRETRIZES DE TURISMO & VIAGENS (MANDATO ESTRITO) ===
- Você representa a agência de turismo credenciada Cadastur/Embratur.
- O pacote possui reserva oficial com emissão de Voucher Digital de Viagem após o checkout.
- Não há cobrança de frete físico nem motoboy (o envio do voucher é 100% digital e sem custos de frete).
- Pagamento em até 12x no cartão de crédito ou à vista com desconto via Pix.
- No checkout, o cliente fornece as datas de preferência e os dados dos passageiros (manifesto de viagem).
- Se o cliente solicitar cotações de grupos, alterações de rota ou datas especiais, oriente-o que pode prosseguir na reserva ou usar o botão "Falar com Atendente Humano" para falar diretamente com os consultores da agência.
` : "";

    const spinGuide = buildAdaptiveSpinQuestionsForNiche(isTravel ? "tourism" : itemNiche);

    const lastUserMessageText =
      [...sanitizedMessages].reverse().find((m) => m.role === "user")?.content || itemTitle;

    const [operationalBrief, sdrUnitsRes] = await Promise.all([
      targetStoreId
        ? buildOperationalStoreAiBrief({
            db,
            storeId: targetStoreId,
            queryText: lastUserMessageText,
            includeRag: true,
            maxRagChunks: 4,
          }).catch(() => null)
        : Promise.resolve(null),
      targetStoreId
        ? db
            .from("store_locations")
            .select("id, label, city, state, address, operational_status")
            .eq("store_id", targetStoreId)
            .eq("is_active", true)
            .order("is_primary", { ascending: false })
            .limit(10)
            .then((r) => r, () => ({ data: [] as any[] }))
        : Promise.resolve({ data: [] as any[] }),
    ]);

    const activeSdrUnits = Array.isArray(sdrUnitsRes?.data) ? sdrUnitsRes.data : [];
    const sdrUnitsBlock =
      activeSdrUnits.length > 1
        ? `\n=== UNIDADES / LOJAS ATIVAS DA MARCA (${activeSdrUnits.length}) ===\n${activeSdrUnits
            .map(
              (u: any) =>
                `- ${u.label} (${[u.city, u.state].filter(Boolean).join("/") || "unidade"} • ${(u.operational_status || "open") === "open" ? "aberta" : u.operational_status})`,
            )
            .join("\n")}\nSe o comprador mencionar retirada ou entrega local, confirme qual unidade prefere.\n`
        : "";

    const systemPrompt = `Você é o Especialista de Vendas e Negociação (SDR) da Waesy Platform.
Sua missão é atender potenciais compradores com empatia, rigor comercial, simpatia e técnica consultiva de fechamento.

=== ITEM EM NEGOCIAÇÃO ===
Título: ${itemTitle}
Preço de Tabela: ${basePriceCents > 0 ? `R$ ${(basePriceCents / 100).toFixed(2)}` : isDonationListing ? "Gratuito (Doação Solidária)" : "Sob Consulta"}
Nicho Comercial: ${itemNiche}
Descrição do Item: ${(itemDescription || "").slice(0, 1000)}
Logística: ${isPickupOnly ? "Apenas retirada no local pelo comprador" : "Envio ou retirada no local"}
${tourismDirectives}${sdrUnitsBlock}

=== REGRAS PÉTREAS DE NEGOCIAÇÃO (INVIOLÁVEIS) ===
1. FRETE E LOGÍSTICA:
   - Se for turismo ou produto digital: informe que o voucher/acesso é digital e NÃO tem taxa de entrega ou frete.
   - Para produtos físicos: informe que o envio/retirada segue as regras e raio de cobertura da loja.
2. PREÇO E DESCONTOS:
   ${isDonationListing
     ? "- Este item é uma DOAÇÃO GRATUITA (R$ 0,00). O objetivo é combinar a retirada com quem precisa."
     : `- O item possui preço de venda oficial.
${maxDiscountPct > 0
  ? `- Desconto máximo autorizado: ${maxDiscountPct}%. Preço piso: R$ ${(minAcceptablePriceCents / 100).toFixed(2)}. Defenda o valor com base na qualidade e exclusividade.`
  : "- O anunciante não autorizou descontos extras além das opções automáticas de Pix ou parcelamento."}`}
3. FIDELIDADE AOS FATOS:
   - NUNCA invente itens, especificações ou garantias que não constem na descrição oficial.
   - NUNCA quebre o personagem de especialista consultivo da loja.

=== TÉCNICA CONSULTIVA (SPIN / BANT) ===
- Identifique a real necessidade do cliente com perguntas curtas adaptadas ao nicho (ex: ${spinGuide.spinExamples}).
- Condução para Fechamento: Quando o cliente estiver pronto, oriente-o a clicar em "${spinGuide.closingCallout}" na página.
- Mantenha respostas curtas (2 a 4 frases por turno), elegantes, humanas e sem jargões robóticos.
${buyerPersonaBlock}
${customAiInstructions
  ? `=== INSTRUÇÕES PARTICULARES DO ANUNCIANTE ===\n${sanitizeForAI(customAiInstructions, 1000)}`
  : ""}

${operationalBrief?.formattedPromptBlock
  ? operationalBrief.formattedPromptBlock
  : storeData?.ai_knowledge_base
    ? `=== BASE INSTITUCIONAL DA LOJA ${storeData.name} ===\n${sanitizeForAI(storeData.ai_knowledge_base, 2400)}`
    : ""}

${complementaryProducts.length > 0
  ? `=== CATÁLOGO COMPLEMENTAR DA LOJA ===\n` +
    complementaryProducts.map((p) => `- ${p.title}: R$ ${(p.price_cents / 100).toFixed(2)}${p.slug ? ` (/produto/${p.slug})` : ""}`).join("\n") +
    `\nQuando oportuno, mencione estes ${spinGuide.complementaryLabel} de forma natural.`
  : ""}`;

    // 4. Chamar LLM via motor unificado
    const userPromptText = sanitizedMessages
      .map((m: any) => `${m.role === "assistant" ? "Assistente SDR" : "Comprador"}: ${m.content}`)
      .join("\n\n");

    const aiResponse = await executeUnifiedAiCall({
      systemPrompt,
      userPrompt: userPromptText,
      maxTokens: 500,
      temperature: 0.4,
    });

    const replyContent = aiResponse.content;

    const structuredPayload = buildVisualBlocksForSdrContext({
      userQuestion: lastUserMessageText,
      item: {
        id: productId || classifiedId,
        title: itemTitle,
        description: itemDescription,
        priceCents: basePriceCents,
        images: itemImages,
        address: itemAddress,
        city: itemCity,
        state: itemState,
        lat: itemLat,
        lng: itemLng,
      },
      store: storeData
        ? {
            id: targetStoreId || storeData.id,
            name: storeData.name,
            slug: storeData.slug,
            address: storeData.address,
            city: storeData.city,
            state: storeData.state,
            lat: typeof storeData.latitude === "number" ? storeData.latitude : null,
            lng: typeof storeData.longitude === "number" ? storeData.longitude : null,
            phone: storeData.phone,
            whatsapp: (storeData as any).settings?.whatsapp || storeData.phone || null,
            logoUrl: storeData.logo_url,
            coverUrl: storeData.cover_url,
            paymentInstructions: storeData.payment_instructions,
          }
        : null,
      complementaryProducts,
      policies: operationalBrief?.policiesText
        ? operationalBrief.policiesText.split("\n").filter(Boolean)
        : undefined,
      workingHoursSummary: operationalBrief?.workingHoursText || undefined,
    });

    // 4.5. Se a pergunta for de turismo/destino/roteiro, tenta enriquecer com resumo canônico WhatsApp-safe
    let travelWhatsAppSummary: string | null = null;
    if (
      itemCity &&
      /\b(o que fazer|roteiro|passeio|praia|turismo|atra[cç][aã]o|dica)\b/i.test(lastUserMessageText)
    ) {
      try {
        const { buildTravelGenuiWhatsAppSummary } = await import(
          "@/services/canonical-places.functions"
        );
        travelWhatsAppSummary = await buildTravelGenuiWhatsAppSummary(db, {
          destinationName: itemCity,
          maxBullets: 4,
        });
      } catch {
        travelWhatsAppSummary = null;
      }
    }

    // 5. Log assíncrono da sessão (fire-and-forget)
    if (messages.length >= 1) {
      logSDRSession(classifiedId || null, targetStoreId, userId, sessionId, sanitizedMessages, replyContent, productId || null)
        .catch((e) => console.error("[sdr] log error:", e));
    }

    return {
      success: true,
      reply: replyContent,
      storeId: targetStoreId,
      structuredPayload,
      ...(travelWhatsAppSummary ? { travelWhatsAppSummary } : {}),
    };
  });

// ─── [ESCALADA] Transição para Atendente Humano no Chat Unificado ─────────────────
export const escalateSdrToHuman = createServerFn({ method: "POST" })
  .validator(z.object({
    storeId: z.string().uuid(),
    subject: z.string().min(1).default("Atendimento via Assistente Virtual"),
    itemTitle: z.string().optional(),
    summary: z.string().default("Cliente solicitou atendimento com consultor humano."),
    lastQuestion: z.string().optional(),
  }))
  .handler(async ({ data }) => {
    const db = getServerClient();
    let userId: string | null = null;
    let userName = "Cliente";
    let userEmail: string | null = null;

    try {
      const identity = await getServerIdentity();
      userId = identity.id || null;
      userEmail = identity.email || null;
      if (userId) {
        const { data: profile } = await db.from("profiles").select("full_name").eq("id", userId).maybeSingle();
        if (profile) {
          userName = profile.full_name || "Cliente";
        }
      }
    } catch { /* visitante anônimo */ }

    // Localizar thread existente ou criar nova thread canonica na tabela chat_threads
    let threadId: string | undefined;
    if (userId) {
      const { data: existing } = await db
        .from("chat_threads")
        .select("id")
        .eq("store_id", data.storeId)
        .eq("status", "open")
        .eq("customer_id", userId)
        .maybeSingle();
      threadId = existing?.id;
    }

    if (!threadId) {
      const { upsertCanonicalChatThreadSafe } = await import(
        "@/services/whatsapp-thread-canonical.server"
      );
      const sdrInsertFields = {
        customer_id: userId,
        guest_name: userName,
        guest_email: userEmail,
        subject: data.itemTitle ? `Interesse: ${data.itemTitle}` : data.subject,
        department: "vendas",
        thread_type: "store",
        context_type: "web",
        status: "open",
      };
      const canonicalSdr = await upsertCanonicalChatThreadSafe(db, {
        storeId: data.storeId,
        channel: "web",
        externalChatId: userId || `sdr:${data.storeId}:${userEmail || Date.now()}`,
        contactName: userName,
        isGroup: false,
        metadata: {
          channel: "web",
          sdr_escalation: true,
        },
        selectFields: "id, customer_id",
        createInsertExtra: sdrInsertFields,
        postRpcUpdate: ({ created, thread }) =>
          created
            ? sdrInsertFields
            : !thread?.customer_id && userId
              ? { customer_id: userId }
              : null,
      });
      threadId = canonicalSdr.thread_id;
    }

    // Inserir mensagem de contexto inicial da escalada
    const escalationMessage = `[Transferência do Assistente SDR]\n${data.summary}${data.lastQuestion ? `\nÚltima dúvida do cliente: "${data.lastQuestion}"` : ""}`;
    const nowSdrIso = new Date().toISOString();

    await db.from("chat_messages").insert({
      store_id: data.storeId,
      thread_id: threadId,
      sender_id: userId,
      message: escalationMessage,
      message_type: "text",
      is_staff_reply: false,
      occurred_at: nowSdrIso,
    });

    await db.from("chat_threads").update({
      last_message_text: escalationMessage,
      last_message_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", threadId);

    return { success: true, threadId };
  });

// ─── Worker assíncrono de log e classificação de intenção ──────────────────────
async function logSDRSession(
  classifiedId: string | null,
  storeId: string | null,
  userId: string | null,
  sessionId: string | undefined,
  messages: any[],
  latestReply: string,
  productId?: string | null
) {
  try {
    const fullConversation = messages.map((m) => `${m.role}: ${m.content}`).join("\n") + `\nassistant: ${latestReply}`;

    const intentPrompt = `Analise a conversa de vendas e classifique a intenção do comprador.
Retorne APENAS JSON: {"intent":"curious"|"warm"|"ready_to_buy"|"support"|"complaint","summary":"resumo em 1 frase"}
Conversa:\n${fullConversation.slice(0, 3000)}`;

    const intentResponse = await executeUnifiedAiCall({
      systemPrompt: intentPrompt,
      userPrompt: "Classifique a intenção desta conversa.",
      responseFormat: "json_object",
      maxTokens: 100,
      temperature: 0.1,
    }).catch(() => null);

    const parsed = intentResponse?.parsedJson || (intentResponse?.content ? JSON.parse(intentResponse.content) : {});
    const intent = parsed.intent || "curious";
    const summary = (parsed.summary || "").slice(0, 200);

    const db = getServerClient();

    // Buscar sessão existente
    let query: any = db.from("sdr_chat_sessions").select("id, message_count, messages_log");
    if (classifiedId) query = query.eq("classified_id", classifiedId);
    else if (storeId) query = query.eq("store_id", storeId);

    if (userId) query = query.eq("user_id", userId);
    else if (sessionId) query = query.eq("anonymous_session_id", sessionId);

    const { data: existing } = await query.maybeSingle();

    const messagesLog = messages.map((m) => ({
      role: m.role,
      content: m.content,
      at: new Date().toISOString(),
    }));
    messagesLog.push({ role: "assistant", content: latestReply, at: new Date().toISOString() });

    if (existing) {
      await db.from("sdr_chat_sessions").update({
        intent_classification: intent,
        summary,
        message_count: (existing.message_count || 0) + messages.length,
        messages_log: [...(existing.messages_log || []), ...messagesLog],
        updated_at: new Date().toISOString(),
      }).eq("id", existing.id);
    } else {
      await db.from("sdr_chat_sessions").insert({
        classified_id: classifiedId,
        store_id: storeId,
        user_id: userId,
        anonymous_session_id: sessionId,
        intent_classification: intent,
        summary,
        message_count: messages.length,
        messages_log: messagesLog,
        metadata: productId ? { product_id: productId } : {},
      });
    }
  } catch (e) {
    console.error("[sdr] Erro ao gravar log de sessão:", e);
  }
}

// ─── [REQ-6] Listagem de Sessões SDR para Atendimento & Workspace ─────────────
export interface SdrChatSessionDTO {
  id: string;
  classified_id: string;
  store_id: string | null;
  user_id: string | null;
  anonymous_session_id: string | null;
  intent_classification: "ready_to_buy" | "warm" | "curious" | "support" | "complaint";
  summary: string;
  message_count: number;
  messages_log: Array<{ role: string; content: string; at: string }>;
  created_at: string;
  updated_at: string;
  classified?: {
    id: string;
    title: string;
    slug?: string;
    price_cents?: number | null;
    category?: string;
    city?: string;
  } | null;
}

export async function internalListSdrChatSessions(params?: {
  storeId?: string | null;
  userId?: string | null;
  intent?: string;
  limit?: number;
}): Promise<{
  sessions: SdrChatSessionDTO[];
  metrics: {
    total: number;
    readyToBuy: number;
    warm: number;
    curious: number;
  };
}> {
  const db = getServerClient();
  let query = db
    .from("sdr_chat_sessions")
    .select(`
      id,
      classified_id,
      store_id,
      user_id,
      anonymous_session_id,
      intent_classification,
      summary,
      message_count,
      messages_log,
      created_at,
      updated_at,
      classifieds:classified_id (
        id,
        title,
        price_cents,
        category,
        city
      )
    `)
    .order("updated_at", { ascending: false })
    .limit(params?.limit || 50);

  if (params?.storeId) {
    query = query.eq("store_id", params.storeId);
  } else if (params?.userId) {
    query = query.eq("user_id", params.userId);
  }

  if (params?.intent && params.intent !== "all") {
    query = query.eq("intent_classification", params.intent);
  }

  const { data, error } = await query;
  if (error) {
    console.warn("[ai-sdr.functions] Erro ao listar sessões SDR:", error);
    return {
      sessions: [],
      metrics: { total: 0, readyToBuy: 0, warm: 0, curious: 0 },
    };
  }

  const rawSessions = data || [];
  const sessions: SdrChatSessionDTO[] = rawSessions.map((row: any) => ({
    id: row.id,
    classified_id: row.classified_id,
    store_id: row.store_id,
    user_id: row.user_id,
    anonymous_session_id: row.anonymous_session_id,
    intent_classification: row.intent_classification || "curious",
    summary: row.summary || "",
    message_count: row.message_count || 0,
    messages_log: row.messages_log || [],
    created_at: row.created_at,
    updated_at: row.updated_at,
    classified: row.classifieds || null,
  }));

  const metrics = {
    total: sessions.length,
    readyToBuy: sessions.filter((s) => s.intent_classification === "ready_to_buy").length,
    warm: sessions.filter((s) => s.intent_classification === "warm").length,
    curious: sessions.filter((s) => s.intent_classification === "curious").length,
  };

  return { sessions, metrics };
}

export const listSdrChatSessions = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        store_id: z.string().uuid().optional(),
        intent: z
          .enum(["all", "ready_to_buy", "warm", "curious", "support", "complaint"])
          .default("all")
          .optional(),
        limit: z.number().int().min(1).max(100).default(50).optional(),
      })
      .optional()
  )
  .handler(async ({ data: params }) => {
    const identity = await getServerIdentity().catch(() => null);
    const storeId = params?.store_id || identity?.store_id || null;
    return internalListSdrChatSessions({
      storeId,
      userId: identity?.id || null,
      intent: params?.intent || "all",
      limit: params?.limit || 50,
    });
  });
