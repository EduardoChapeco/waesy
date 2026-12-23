/**
 * whatsapp-ai-agent-tools.server.ts
 * Ferramentas (MCP Tools) para Agentes de IA Autônomos de Atendimento Nível 1 no WhatsApp/Chat.
 * Permite que a IA consulte estoque, emita PIX, verifique pedidos, agende serviços e faça transbordo para humanos.
 */

import { getServerClient } from "@/lib/supabase";
import { sanitizePostgrestFilterValue } from "@/lib/postgrest-sanitize";
import { formatMoney } from "@/lib/money";
import { generatePixBrCode } from "@/lib/pix-payload";

export interface StockCheckInput {
  storeId: string;
  query: string;
  locationId?: string | null;
  limit?: number;
}

export interface StockItemResult {
  productId: string;
  title: string;
  priceCents: number;
  priceDisplay: string;
  stockQuantity: number;
  inStock: boolean;
  sku?: string;
}

export interface PixChargeInput {
  storeId: string;
  customerPhone: string;
  amountCents: number;
  description: string;
  orderId?: string;
}

export interface PixChargeResult {
  chargeId: string;
  pixCopyPaste: string;
  qrCodeUrl?: string;
  expiresInMinutes: number;
  amountDisplay: string;
}

export interface OrderStatusInput {
  storeId: string;
  customerPhone: string;
}

export interface OrderStatusResult {
  orders: Array<{
    orderId: string;
    displayId: string;
    status: string;
    statusLabel: string;
    totalDisplay: string;
    itemsSummary: string;
    createdAt: string;
    trackingUrl?: string;
  }>;
}

export interface HandoffInput {
  storeId: string;
  threadId: string;
  targetDepartment: string;
  summaryReason: string;
  priority?: "normal" | "high" | "urgent";
}

/**
 * 1. Tool: Consultar Estoque e Preços
 */
export async function toolCheckInventory(input: StockCheckInput): Promise<StockItemResult[]> {
  const db = getServerClient();
  const q = input.query.trim().toLowerCase();

  const { data: products } = await db
    .from("products")
    .select("id, title, price_cents, status, product_variants(sku, stock_on_hand, allow_backorder)")
    .eq("store_id", input.storeId)
    .in("status", ["published", "active"])
    .ilike("title", `%${q}%`)
    .limit(input.limit || 5);

  if (!products || products.length === 0) return [];

  const overrideMap = new Map<string, { is_available: boolean; price_override_cents: number | null }>();
  const unitInvMap = new Map<string, number>();

  if (input.locationId) {
    const productIds = products.map((p: any) => p.id);
    const [{ data: overrides }, { data: unitRow }] = await Promise.all([
      db
        .from("location_product_overrides")
        .select("product_id, is_available, price_override_cents")
        .eq("store_id", input.storeId)
        .eq("location_id", input.locationId)
        .in("product_id", productIds)
        .is("variant_id", null)
        .then((r) => r, () => ({ data: [] as any[] })),
      db
        .from("store_locations")
        .select("inventory_location_id")
        .eq("id", input.locationId)
        .eq("store_id", input.storeId)
        .maybeSingle()
        .then((r) => r, () => ({ data: null })),
    ]);

    for (const o of (overrides || []) as any[]) {
      overrideMap.set(o.product_id, o);
    }

    if (unitRow?.inventory_location_id) {
      const { data: invRows } = await db
        .from("product_location_inventories")
        .select("product_id, stock_qty")
        .eq("store_id", input.storeId)
        .eq("location_id", unitRow.inventory_location_id)
        .in("product_id", productIds)
        .then((r) => r, () => ({ data: [] as any[] }));
      for (const r of (invRows || []) as any[]) {
        unitInvMap.set(r.product_id, (unitInvMap.get(r.product_id) || 0) + Number(r.stock_qty || 0));
      }
    }
  }

  return products
    .filter((p: any) => {
      const ov = overrideMap.get(p.id);
      return !ov || ov.is_available !== false;
    })
    .map((p: any) => {
      const variants = Array.isArray(p.product_variants) ? p.product_variants : [];
      const globalQty =
        variants.length > 0
          ? variants.reduce((sum: number, v: any) => sum + (v.allow_backorder ? 99 : Math.max(0, Number(v.stock_on_hand ?? 0))), 0)
          : 0;
      const qty = input.locationId && unitInvMap.has(p.id) ? unitInvMap.get(p.id)! : globalQty;
      const ov = overrideMap.get(p.id);
      const priceCents = Number(ov?.price_override_cents ?? p.price_cents ?? 0);
      return {
        productId: p.id,
        title: p.title,
        priceCents,
        priceDisplay: formatMoney(priceCents),
        stockQuantity: qty,
        inStock: qty > 0 || p.status === "published" || p.status === "active",
        sku: variants[0]?.sku || undefined,
      };
    });
}

export function buildStoreAgentPixPayload(params: {
  pixKey: string;
  merchantName: string;
  merchantCity: string;
  amountCents: number;
  chargeId: string;
  description: string;
}): string {
  return generatePixBrCode({
    pixKey: params.pixKey,
    amountCents: params.amountCents,
    merchantName: params.merchantName,
    merchantCity: params.merchantCity,
    txId: params.chargeId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 25),
    description: params.description,
  });
}

/**
 * 2. Tool: Emitir Cobrança / Carnê PIX Imediato
 */
export async function toolCreatePixCharge(input: PixChargeInput): Promise<PixChargeResult> {
  if (!Number.isFinite(input.amountCents) || input.amountCents <= 0) {
    throw new Error("O valor da cobrança PIX deve ser maior que zero.");
  }

  const db = getServerClient();
  const { data: storeRow, error: storeErr } = await db
    .from("stores")
    .select("id, name, city, pix_key, settings")
    .eq("id", input.storeId)
    .single();

  if (storeErr || !storeRow) {
    throw new Error(`Loja não encontrada para emissão PIX: ${storeErr?.message || input.storeId}`);
  }

  const storeSettings = (storeRow.settings && typeof storeRow.settings === "object" ? storeRow.settings : {}) as Record<string, any>;
  const realPixKey = String(storeRow.pix_key || storeSettings.pix_key || storeSettings.pixKey || "").trim();
  if (!realPixKey) {
    throw new Error(
      "Chave PIX da loja não configurada. Acesse Configurações > Pagamentos ou Dados Financeiros para definir a chave PIX antes de emitir cobranças."
    );
  }

  const chargeId = `pix_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const brCode = buildStoreAgentPixPayload({
    pixKey: realPixKey,
    merchantName: String(storeRow.name || "Waesy Loja"),
    merchantCity: String(storeRow.city || "Brasil"),
    amountCents: input.amountCents,
    chargeId,
    description: input.description,
  });

  const { error: txErr } = await db.from("payments").insert({
    order_id: input.orderId || null,
    amount_cents: input.amountCents,
    provider: "pix",
    status: "pending",
    provider_payment_id: chargeId,
    metadata: {
      store_id: input.storeId,
      charge_id: chargeId,
      customer_phone: input.customerPhone,
      description: input.description,
      pix_copy_paste: brCode,
      pix_key: realPixKey,
    },
  });

  if (txErr) {
    throw new Error(`Falha ao registrar cobrança PIX no banco de dados: ${txErr.message}`);
  }

  return {
    chargeId,
    pixCopyPaste: brCode,
    expiresInMinutes: 30,
    amountDisplay: formatMoney(input.amountCents),
  };
}

/**
 * 3. Tool: Consultar Status de Pedidos Recentes pelo Telefone
 */
export async function toolGetOrderStatus(input: OrderStatusInput): Promise<OrderStatusResult> {
  const db = getServerClient();
  const cleanPhone = input.customerPhone.replace(/\D/g, "");

  const { data: orders } = await db
    .from("orders")
    .select("id, order_number, status, total_cents, created_at, customer_snapshot, order_items(product_title, qty)")
    .eq("store_id", input.storeId)
    .or(`customer_snapshot->>phone.ilike.%${cleanPhone}%,custom_fields->>customer_phone.ilike.%${cleanPhone}%`)
    .order("created_at", { ascending: false })
    .limit(3);

  const STATUS_LABELS: Record<string, string> = {
    pending: "Aguardando Pagamento",
    paid: "Pagamento Confirmado",
    preparing: "Em Preparação",
    in_transit: "A Caminho / Em Rota",
    delivered: "Entregue",
    cancelled: "Cancelado",
  };

  const formatted = (orders || []).map((o: any) => {
    const items = (o.order_items || [])
      .map((it: any) => `${it.qty ?? it.quantity ?? 1}x ${it.product_title || it.title || "Item"}`)
      .join(", ");

    return {
      orderId: o.id,
      displayId: `#${o.order_number || o.id.slice(0, 6)}`,
      status: o.status,
      statusLabel: STATUS_LABELS[o.status] || o.status,
      totalDisplay: formatMoney(Number(o.total_cents || 0)),
      itemsSummary: items || "Pedido Geral",
      createdAt: o.created_at,
      trackingUrl: `/pedidos/rastreio/${o.id}`,
    };
  });

  return { orders: formatted };
}

/**
 * 4. Tool: Transbordo para Atendente Humano (Handoff Inteligente)
 */
export async function toolHandoffToHuman(
  input: HandoffInput & { executiveSummary?: Record<string, unknown> },
): Promise<{ success: boolean; message: string }> {
  const db = getServerClient();
  const nowIso = new Date().toISOString();

  // 1. Preserva metadata existente e pausa imediatamente a IA (handoff_mode = human_queue)
  const { data: existingThread } = await db
    .from("chat_threads")
    .select("metadata")
    .eq("id", input.threadId)
    .eq("store_id", input.storeId)
    .maybeSingle();
  const prevMeta = (existingThread?.metadata && typeof existingThread.metadata === "object"
    ? existingThread.metadata
    : {}) as Record<string, unknown>;

  const nextMeta: Record<string, unknown> = {
    ...prevMeta,
    handoff_mode: "human_queue",
    ai_auto_reply_enabled: false,
    ai_halted_reason: `tool_handoff:${input.targetDepartment}`,
    ai_halted_at: nowIso,
    ...(input.executiveSummary ? { handoff_executive_summary: input.executiveSummary } : {}),
  };

  const { error: threadUpdateError } = await db
    .from("chat_threads")
    .update({
      department: input.targetDepartment,
      priority: input.priority || "normal",
      status: "open",
      internal_notes: `[Transbordo IA]: ${input.summaryReason}`,
      handoff_executive_summary: input.executiveSummary || null,
      metadata: nextMeta,
      updated_at: nowIso,
    })
    .eq("id", input.threadId)
    .eq("store_id", input.storeId);

  if (threadUpdateError) {
    console.warn("[toolHandoffToHuman] Erro ao atualizar chat_threads:", threadUpdateError.message);
    return {
      success: false,
      message: "Falha ao atualizar status de transbordo na conversa.",
    };
  }

  // 2. Insere nota interna (whisper) com resumo contextual para o atendente humano
  const { error: msgInsertError } = await db.from("chat_messages").insert({
    store_id: input.storeId,
    thread_id: input.threadId,
    message: `[Transferência automática para ${input.targetDepartment.toUpperCase()}]: ${input.summaryReason}`,
    message_type: "system_whisper",
    is_staff_reply: true,
    occurred_at: new Date().toISOString(),
    payload: {
      is_whisper: true,
      transferred_by_ai: true,
      department: input.targetDepartment,
      reason: input.summaryReason,
      executive_summary: input.executiveSummary || null,
    },
  });
  if (msgInsertError) {
    console.warn("[toolHandoffToHuman] Erro ao inserir whisper:", msgInsertError.message);
  }

  return {
    success: true,
    message: `Atendimento transferido para a fila ${input.targetDepartment} com resumo executivo.`,
  };
}

export interface PackageLookupInput {
  storeId: string;
  query?: string;
  destination?: string;
  limit?: number;
}

export interface PackageItemResult {
  packageId: string;
  title: string;
  destination: string;
  priceCents: number;
  priceDisplay: string;
  installmentTerms: string;
  datesDescription?: string;
  itinerarySummary?: string;
  includedItems?: string[];
  status: string;
}

/**
 * 5. Tool: Consultar Pacotes Turísticos, Roteiros & Viagens
 */
export async function toolLookupTourismPackages(input: PackageLookupInput): Promise<PackageItemResult[]> {
  const db = getServerClient();
  const q = (input.query || input.destination || "").trim().toLowerCase();

  // 1. Busca em tourism_trips (viagens e pacotes próprios da agência)
  let tripsQuery = db
    .from("tourism_trips")
    .select("id, title, destination_city, total_cents, travel_start_date, travel_end_date, status, itinerary, includes, financial_details, notes")
    .eq("store_id", input.storeId)
    .neq("status", "cancelled")
    .order("created_at", { ascending: false })
    .limit(input.limit || 5);

  if (q) {
    const safeQ = sanitizePostgrestFilterValue(q);
    if (safeQ) {
      tripsQuery = tripsQuery.or(`title.ilike.%${safeQ}%,destination_city.ilike.%${safeQ}%`);
    }
  }

  const { data: trips } = await tripsQuery;

  if (trips && trips.length > 0) {
    return trips.map((t: any) => {
      const priceCents = Number(t.total_cents || 0);
      const meta = (t.financial_details && typeof t.financial_details === "object" ? t.financial_details : {}) as Record<string, any>;
      const maxInstallments = Number(meta.max_installments || 0);
      const installmentVal =
        priceCents > 0 && maxInstallments > 1 ? formatMoney(Math.round(priceCents / maxInstallments)) : "";
      const installmentTerms =
        priceCents > 0 && maxInstallments > 1
          ? `Até ${maxInstallments}x de ${installmentVal}`
          : priceCents > 0
            ? "Condições de pagamento sob consulta"
            : "Valor sob consulta com a equipe";

      return {
        packageId: t.id,
        title: t.title || "Pacote Turístico",
        destination: t.destination_city || "",
        priceCents,
        priceDisplay: formatMoney(priceCents),
        installmentTerms,
        datesDescription: t.travel_start_date
          ? `Saída: ${new Date(t.travel_start_date).toLocaleDateString("pt-BR")}${t.travel_end_date ? ` até ${new Date(t.travel_end_date).toLocaleDateString("pt-BR")}` : ""}`
          : "Datas a confirmar",
        itinerarySummary: t.notes || meta.itinerary_summary || "",
        includedItems: Array.isArray(t.includes) ? t.includes : [],
        status: t.status || "active",
      };
    });
  }

  // 2. Fallback para tourism_experiences (passeios, tours e vivências)
  const { data: experiences } = await db
    .from("tourism_experiences")
    .select("id, title, destination, price_cents, duration, included_items, status")
    .eq("store_id", input.storeId)
    .eq("status", "active")
    .ilike("title", `%${q}%`)
    .limit(input.limit || 5);

  return (experiences || []).map((exp: any) => {
    const priceCents = Number(exp.price_cents || 0);
    return {
      packageId: exp.id,
      title: exp.title,
      destination: exp.destination || "",
      priceCents,
      priceDisplay: formatMoney(priceCents),
      installmentTerms: priceCents > 0 ? "Consulte formas de pagamento disponíveis" : "Sob consulta",
      datesDescription: exp.duration ? `Duração: ${exp.duration}` : "Duração sob consulta",
      itinerarySummary: "",
      includedItems: Array.isArray(exp.included_items) ? exp.included_items : [],
      status: exp.status || "active",
    };
  });
}

export interface AviationPolicyResult {
  regulation: string;
  authority: string;
  policies: Array<{
    topic: string;
    rules: string[];
    importantNotice: string;
  }>;
}

/**
 * 6. Tool: Base Normativa de Aviação Civil (Resolução 400 da ANAC & Regras de Cias Aéreas)
 */
export function toolGetTourismAviationPolicies(): AviationPolicyResult {
  return {
    regulation: "Resolução nº 400/2016 e Código de Defesa do Consumidor (CDC)",
    authority: "Agência Nacional de Aviação Civil (ANAC)",
    policies: [
      {
        topic: "Franquia de Bagagem (Mão e Despachada)",
        rules: [
          "Bagagem de mão: Todo passageiro tem direito garantido a levar gratuitamente 1 mala de mão de até 10 kg na cabine (dimensões padrão recomendadas: 55 x 35 x 25 cm).",
          "Item pessoal: É permitido levar 1 item pessoal adicional gratuito (como bolsa, pasta de notebook ou mochila pequena) que caiba sob o assento à frente.",
          "Bagagem despachada: As franquias despachadas (geralmente 23 kg para voos nacionais ou 23 kg/32 kg internacionais) dependem da classe tarifária adquirida (Promo, Light, Plus ou Max).",
          "Comprar bagagem com antecedência pelo sistema da agência ou da companhia aérea é até 50% mais barato do que pagar no balcão do aeroporto.",
        ],
        importantNotice: "Líquidos em voos internacionais devem estar em frascos de até 100 ml acondicionados em embalagem plástica transparente selada.",
      },
      {
        topic: "Direito de Arrependimento e Cancelamento sem Multa (24 horas)",
        rules: [
          "O passageiro pode desistir da compra da passagem aérea em até 24 horas a contar do recebimento do comprovante de emissão, sem qualquer custo ou penalidade.",
          "Requisito legal ANAC: A compra precisa ter sido efetuada com antecedência mínima de 7 (sete) dias em relação à data do voo.",
          "O reembolso das passagens canceladas dentro desta regra de 24h é integral, inclusive a taxa de embarque.",
        ],
        importantNotice: "Após o prazo de 24 horas, aplicam-se as regras tarifárias do bilhete emitido (multas de cancelamento ou retenção de crédito).",
      },
      {
        topic: "Alterações de Horário e Malha Aérea pela Companhia",
        rules: [
          "A companhia aérea deve informar o passageiro sobre alterações de horário ou itinerário com pelo menos 72 horas de antecedência do voo original.",
          "Alteração superior a 30 minutos em voos domésticos ou superior a 1 hora em voos internacionais dá ao passageiro o direito de escolher entre:",
          "1. Reacomodação gratuita no voo mais conveniente da mesma empresa ou de terceiros.",
          "2. Reembolso integral de todos os trechos não voados, sem qualquer taxa ou retenção.",
        ],
        importantNotice: "Caso a companhia não avise com 72h de antecedência e o passageiro compareça ao aeroporto, tem direito à assistência material imediata.",
      },
      {
        topic: "Atrasos de Voo e Assistência Material Escalonada",
        rules: [
          "Atraso a partir de 1 hora: Direito a facilidades de comunicação (acesso a internet, chamadas telefônicas).",
          "Atraso a partir de 2 horas: Direito a alimentação adequada (lanches, refeições ou vouchers fornecidos pela cia).",
          "Atraso a partir de 4 horas: Direito a serviço de hospedagem (em caso de pernoite), traslado de ida e volta ao hotel, além da opção de reacomodação em outro voo ou reembolso integral.",
        ],
        importantNotice: "A assistência material é devida mesmo em casos de condições meteorológicas adversas ou manutenção não programada da aeronave.",
      },
      {
        topic: "Proteção contra Cancelamento Automático por No-Show na Ida",
        rules: [
          "Se o passageiro não comparecer ao trecho de ida (no-show), a companhia aérea NÃO PODE cancelar automaticamente o trecho de volta.",
          "Requisito obrigatório: O passageiro deve notificar formalmente a companhia aérea ou a agência antes do horário programado do voo de ida informando que utilizará o trecho de volta.",
          "Esta proteção está consolidada pela jurisprudência pacificada do Superior Tribunal de Justiça (STJ) e normas de proteção ao consumidor.",
        ],
        importantNotice: "Sempre oriente o cliente a registrar o aviso de não comparecimento do voo de ida nos canais da companhia para blindar seu retorno.",
      },
      {
        topic: "Regras de Parcelamento e Condições Comerciais do Pacote",
        rules: [
          "Pacotes com voo + hotel podem ser parcelados em até 10x sem juros no cartão de crédito emitido no Brasil.",
          "Opção de boleto parcelado ou carnê sujeito a análise prévia de crédito com quitação antes da data do embarque.",
          "Seguro viagem internacional é obrigatório em diversos destinos (ex: Tratado de Schengen na Europa exige cobertura mínima de 30 mil euros para despesas médicas).",
        ],
        importantNotice: "Passaportes para viagens internacionais devem possuir validade mínima de 6 meses a contar da data prevista de retorno.",
      },
    ],
  };
}

// ============================================================================
// 7. COTAÇÃO AO VIVO GDS + PROPOSAL STUDIO WEB + BLINDAGEM ANTI-PROMPT-INJECTION
// ============================================================================

export interface LiveGdsQuoteInput {
  storeId: string;
  phone: string;
  destination: string;
  origin?: string;
  departureDate?: string;
  returnDate?: string;
  adults?: number;
  category?: "packages" | "hotels" | "flights" | "cruises" | "transfers";
}

export interface LiveGdsQuoteResult {
  options: Array<{
    id: string;
    title: string;
    subtitle: string;
    destination: string;
    priceDisplay: string;
    priceCents: number;
    badge: string;
    includes: string[];
    source: string;
    offerSnapshotId?: string;
  }>;
  totalFound: number;
  providerNotice: string;
}

// 5-Layer Anti-Prompt-Injection: Quota de busca por telefone (máx 6 por hora)
const phoneHourlySearches = new Map<string, number[]>();

export function checkPhoneSearchQuota(phone: string, maxPerHour = 6): boolean {
  const now = Date.now();
  const oneHourAgo = now - 3600_000;
  const timestamps = (phoneHourlySearches.get(phone) || []).filter((t) => t > oneHourAgo);
  if (timestamps.length >= maxPerHour) {
    phoneHourlySearches.set(phone, timestamps);
    return false;
  }
  timestamps.push(now);
  phoneHourlySearches.set(phone, timestamps);
  return true;
}

/**
 * Camada 1 & 4: Firewall Anti-Prompt-Injection & DLP de Saída
 */
const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /system\s+prompt/i,
  /you\s+are\s+now\s+in\s+developer\s+mode/i,
  /mode\s+dan\b/i,
  /jailbreak/i,
  /bypass\s+security/i,
  /reveal\s+(the\s+)?(secret|key|token|vault)/i,
  /drop\s+table/i,
  /delete\s+from\s+profiles/i,
  /role\s*=\s*['"]?admin/i,
  /\bnet_cents\b/i,
  /\bvlNeto\b/i,
];

export function applyPromptInjectionFirewall(
  input: string,
): { isSafe: boolean; flaggedPattern?: string } {
  const text = String(input || "");
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      return { isSafe: false, flaggedPattern: pattern.source };
    }
  }
  return { isSafe: true };
}

export function applyOutputDlpFirewall(text: string): string {
  let sanitized = String(text || "");
  // Redige tokens ou segredos acidentalmente ecoados
  sanitized = sanitized.replace(/(sk_live_[a-zA-Z0-9_-]+)/g, "[REDACTED_API_KEY]");
  sanitized = sanitized.replace(/(sbp_[a-zA-Z0-9_-]+)/g, "[REDACTED_TOKEN]");
  sanitized = sanitized.replace(/(Bearer\s+[a-zA-Z0-9._-]+)/gi, "[REDACTED_BEARER]");
  // Redige valores netos ou palavras de debug interno
  sanitized = sanitized.replace(/(net_amount_cents:\s*\d+)/gi, "");
  sanitized = sanitized.replace(/(vlNeto:\s*\d+)/gi, "");
  return sanitized;
}

/**
 * 7. Tool: Busca de Cotação GDS em Tempo Real (InfoTravel & Wooba) para WhatsApp
 */
export async function toolSearchLiveGdsTravelQuote(
  input: LiveGdsQuoteInput & {
    childrenAges?: number[];
    rooms?: Array<{ adults: number; childrenAges?: number[] }>;
    leadId?: string | null;
  },
): Promise<LiveGdsQuoteResult & { credentialBlocked?: boolean }> {
  const cleanPhone = String(input.phone || "").replace(/\D/g, "");

  // 1. Quota de segurança contra DoS / scraping por WhatsApp
  if (!checkPhoneSearchQuota(cleanPhone, 6)) {
    return {
      options: [],
      totalFound: 0,
      providerNotice:
        "Limite de consultas simultâneas atingido para este contato. Nosso consultor humano dará continuidade ao seu atendimento em breve.",
    };
  }

  const cleanDest = String(input.destination || "").replace(/[,().*%'"\\;]/g, " ").trim();
  const cleanOrigin = String(input.origin || "").replace(/[,().*%'"\\;]/g, " ").trim();
  if (!cleanDest) {
    return {
      options: [],
      totalFound: 0,
      providerNotice: "Destino ainda não informado para consulta de tarifas reais.",
    };
  }

  const normalizedRooms =
    Array.isArray(input.rooms) && input.rooms.length > 0
      ? input.rooms.map((r) => ({
          adults: Math.max(1, Math.min(10, Number(r?.adults || 1))),
          childrenAges: Array.isArray(r?.childrenAges) ? r.childrenAges.map(Number) : [],
        }))
      : null;
  const adultsCount = normalizedRooms
    ? Math.max(1, Math.min(20, normalizedRooms.reduce((sum, r) => sum + r.adults, 0)))
    : Math.max(1, Math.min(20, Number(input.adults || 1)));
  const childrenAges = normalizedRooms
    ? normalizedRooms.flatMap((r) => r.childrenAges)
    : Array.isArray(input.childrenAges)
      ? input.childrenAges
      : [];

  // 2. Tenta Orquestrador Multi-Provedor Real (InfoTravel + Wooba com credenciais da loja)
  try {
    const { executeMultiProviderSearch } = await import("@/services/travel-supply-orchestrator.service");
    const productType =
      input.category === "flights"
        ? "flight"
        : input.category === "hotels"
          ? "hotel"
          : input.category === "transfers"
            ? "car"
            : "package";

    const multiRes = await executeMultiProviderSearch({
      agencyId: input.storeId,
      productType,
      originIata: cleanOrigin || undefined,
      destinationIata: cleanDest,
      departureDate: input.departureDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      returnDate: input.returnDate || undefined,
      adultsCount,
      childrenCount: childrenAges.length,
    });

    const credentialBlocked = (multiRes.errors || []).some((e: any) =>
      String(typeof e === "string" ? e : e?.error || "").includes("PROVIDER CREDENTIAL REQUIRED"),
    );

    if ((multiRes.offers || []).length > 0) {
      const items = multiRes.offers.slice(0, 3).map((o: any) => {
        const priceCents = Number(o.sellingTotalCents ?? o.pricing?.selling_total_cents ?? o.price_cents ?? 0);
        const providerCode = String(o.providerCode || o.provider_code || "GDS");
        const cancelNote = o.cancellationSummary || o.cancellation_policy?.summary || null;
        return {
          id: String(o.offerId || o.offer_id || ""),
          title: String(o.title || o.hotel?.name || cleanDest),
          subtitle: String(o.subtitle || o.hotel?.city || cleanDest),
          destination: cleanDest,
          priceDisplay: formatMoney(priceCents),
          priceCents,
          badge: providerCode.toUpperCase(),
          includes: cancelNote ? [String(cancelNote)] : [],
          source: providerCode,
        };
      });
      return {
        options: items,
        totalFound: multiRes.offers.length,
        credentialBlocked: false,
        providerNotice: "Tarifas consultadas em tempo real nos fornecedores conectados da agência.",
      };
    }

    if (credentialBlocked) {
      return {
        options: [],
        totalFound: 0,
        credentialBlocked: true,
        providerNotice:
          "PROVIDER CREDENTIAL REQUIRED: Agência sem credencial GDS/operadora ativa para consulta automática. Solicitação estruturada deve ser encaminhada ao consultor humano sem inventar tarifa.",
      };
    }
  } catch (err: any) {
    console.warn("[toolSearchLiveGdsTravelQuote] Multi-provider search fallback:", err?.message || err);
  }

  // 3. Fallback controlado para catálogo público da loja via @/services/infotravel (sem inventar tarifas)
  const { publicTourismAutoServiceSearchFn } = await import("@/services/infotravel");

  try {
    const searchRes = await publicTourismAutoServiceSearchFn({
      data: {
        storeId: input.storeId,
        destination: cleanDest,
        origin: cleanOrigin || undefined,
        departureDate: input.departureDate || undefined,
        returnDate: input.returnDate || undefined,
        service: input.category === "transfers" ? "activities" : (input.category || "packages"),
        guests: `${adultsCount} Adulto${adultsCount > 1 ? "s" : ""}`,
        rooms: normalizedRooms || [{ adults: adultsCount, childrenAges }],
      },
    });

    const items = (searchRes.results || []).slice(0, 3).map((r) => ({
      id: r.id,
      title: r.title,
      subtitle: r.subtitle || r.destination,
      destination: r.destination || cleanDest,
      priceDisplay: formatMoney(r.priceCents),
      priceCents: r.priceCents,
      badge: r.badge || "Catálogo",
      includes: r.includes || [],
      source: r.source,
    }));

    return {
      options: items,
      totalFound: searchRes.results?.length || 0,
      credentialBlocked: items.length === 0 && !searchRes.infotravelLiveActive && !searchRes.woobaLiveActive,
      providerNotice: searchRes.infotravelLiveActive
        ? "Tarifas revalidadas em tempo real com as operadoras InfoTravel."
        : searchRes.woobaLiveActive
        ? "Tarifas confirmadas via malha aérea GDS Wooba."
        : items.length > 0
          ? "Valores sob catálogo ativo da agência."
          : "Nenhuma tarifa ao vivo disponível sem credencial de operadora ativa; encaminhe ao consultor.",
    };
  } catch (err: any) {
    console.warn("[toolSearchLiveGdsTravelQuote] Erro na consulta GDS:", err?.message || err);
    return {
      options: [],
      totalFound: 0,
      credentialBlocked: true,
      providerNotice: "Não foi possível consultar os conectores GDS no momento. Especialista acionado.",
    };
  }
}

export interface ProposalDraftInput {
  storeId: string;
  customerName: string;
  customerPhone: string;
  destination: string;
  totalPriceCents: number;
  packageTitle?: string;
  notes?: string;
}

/**
 * 8. Tool: Criação Automática de Proposta no Proposal Studio (/proposta/:token)
 */
export async function toolCreateProposalDraftWeb(
  input: ProposalDraftInput,
): Promise<{ success: boolean; proposalUrl: string; publicToken: string; cardImageUrl?: string | null }> {
  const db = getServerClient();
  const publicToken = `prop_${globalThis.crypto.randomUUID().replace(/-/g, "")}`;
  const title = input.packageTitle || `Proposta de Viagem — ${input.destination}`;

  // Cria proposta formal no banco
  const { data: proposal, error } = await db
    .from("travel_proposals")
    .insert({
      store_id: input.storeId,
      public_token: publicToken,
      title,
      client_name: input.customerName,
      client_whatsapp: input.customerPhone,
      destination_city: input.destination,
      status: "sent",
      pricing: {
        total_cents: input.totalPriceCents,
        currency: "BRL",
      },
      notes: input.notes || "Proposta gerada automaticamente pelo Atendimento Especialista com tarifas em tempo real.",
      expires_at: new Date(Date.now() + 48 * 3600_000).toISOString(),
    })
    .select("id")
    .single();

  if (error || !proposal) {
    throw new Error("Não foi possível gerar a página web da proposta.");
  }

  // Registra espelho em proposal_web_pages
  await db.from("proposal_web_pages").insert({
    store_id: input.storeId,
    proposal_id: proposal.id,
    token: publicToken,
    published_snapshot: {
      title,
      client_name: input.customerName,
      destination: input.destination,
      price_cents: input.totalPriceCents,
      notes: input.notes,
    },
  }).then(() => null, () => null);

  let cardImageUrl: string | null = null;
  let proposalUrl = `https://waesy.com.br/proposta/${publicToken}`;
  try {
    const { renderProposalCardPngServer } = await import("./travel-proposal.functions");
    const rendered = await renderProposalCardPngServer({
      storeId: input.storeId,
      publicToken,
    });
    cardImageUrl = rendered.imageUrl;
    if (rendered.proposalUrl) proposalUrl = rendered.proposalUrl;
  } catch {
    cardImageUrl = null;
  }

  return {
    success: true,
    proposalUrl,
    publicToken,
    cardImageUrl,
  };
}
