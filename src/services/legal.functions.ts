import { createServerFn } from "@tanstack/react-start";
import { getServerClient } from "@/lib/supabase";
import { requirePlatformAdmin } from "@/lib/server-access";
import { z } from "zod";

// ============================================================
// 1. REGISTRO FORENSE DE CONSENTIMENTO & ACEITE (LGPD / COOKIES)
// ============================================================

export const recordConsentLog = createServerFn({ method: "POST" })
 .validator(
 z.object({
 term_type: z.string().default("cookie_policy"),
 version: z.string().default("2.0"),
 session_id: z.string().optional(),
 metadata: z.record(z.any()).optional(),
 }),
 )
 .handler(async ({ data }) => {
 const mod = await import("@/lib/legal-consent.server");
 return mod.recordConsentLogServer(data);
 });

// ============================================================
// 2. CONSULTA PÚBLICA DE DOCUMENTOS LEGAIS POR SLUG
// ============================================================

export const getLegalDocumentBySlug = createServerFn({ method: "GET" })
 .validator(
 z.object({
 slug: z.string(),
 }),
 )
 .handler(async ({ data }) => {
 const db = getServerClient();

 const { data: doc, error } = await db
 .from("legal_documents")
 .select("*")
 .eq("slug", data.slug)
 .eq("is_published", true)
 .maybeSingle();

 if (error) {
 console.error("[LegalFunctions] Erro ao buscar documento legal:", error);
 }

 return doc || null;
 });

/**
 * Retorna todos os documentos legais publicados para uso em drawers de consentimento, onboarding e rodapé
 */
export const getLegalBundle = createServerFn({ method: "GET" }).handler(async () => {
 const db = getServerClient();

 const { data: docs, error } = await db
 .from("legal_documents")
 .select("id, slug, title, category, version, summary, content_markdown, updated_at")
 .eq("is_published", true)
 .order("slug");

 if (error) {
 console.error("[LegalFunctions] Erro ao buscar pacote legal:", error);
 return [];
 }

 return docs || [];
});

// ============================================================
// 3. ADMIN: LISTAGEM DE DOCUMENTOS LEGAIS DA PLATAFORMA
// ============================================================

export const listLegalDocuments = createServerFn({ method: "GET" }).handler(async () => {
 await requirePlatformAdmin();
 const db = getServerClient();

 const { data, error } = await db
 .from("legal_documents")
 .select("*")
 .neq("slug", "platform-global-faq")
 .order("created_at", { ascending: true });

 if (error) {
 throw new Error(error.message || "Erro ao listar documentos legais.");
 }

 return data || [];
});

// ============================================================
// 4. ADMIN: ATUALIZAR DOCUMENTO LEGAL
// ============================================================

export const updateLegalDocument = createServerFn({ method: "POST" })
 .validator(
 z.object({
 id: z.string().uuid(),
 title: z.string().min(3),
 summary: z.string().optional(),
 content_markdown: z.string().min(10),
 version: z.string().min(1),
 is_published: z.boolean().default(true),
 }),
 )
 .handler(async ({ data }) => {
 const identity = await requirePlatformAdmin();
 const db = getServerClient();

 const { data: updated, error } = await db
 .from("legal_documents")
 .update({
 title: data.title,
 summary: data.summary,
 content_markdown: data.content_markdown,
 version: data.version,
 is_published: data.is_published,
 updated_by: identity.id,
 updated_at: new Date().toISOString(),
 })
 .eq("id", data.id)
 .select()
 .single();

 if (error) {
 throw new Error(error.message || "Erro ao atualizar documento legal.");
 }

 return updated;
 });

// ============================================================
// 5. ADMIN: LISTAGEM DE LOGS FORENSES DE ACEITE (AUDITORIA LGPD)
// ============================================================

export const listConsentLogs = createServerFn({ method: "GET" })
 .validator(
 z.object({
 term_type: z.string().optional(),
 search: z.string().optional(),
 limit: z.number().default(50),
 offset: z.number().default(0),
 }),
 )
 .handler(async ({ data }) => {
 await requirePlatformAdmin();
 const db = getServerClient();

 let query = db
 .from("legal_terms_acceptances")
 .select(
 `
 id,
 user_id,
 term_type,
 version,
 ip_address,
 ip_address_hash,
 user_agent,
 session_id,
 signature_hash,
 metadata,
 accepted_at,
 profiles (
 id,
 name:full_name,
 username
 )
 `,
 { count: "exact" },
 )
 .order("accepted_at", { ascending: false })
 .range(data.offset, data.offset + data.limit - 1);

 if (data.term_type && data.term_type !== "all") {
 query = query.eq("term_type", data.term_type);
 }

 if (data.search && data.search.trim()) {
 const { sanitizePostgrestFilterValue } = await import("@/lib/security/operator-url-guard");
 const safeSearch = sanitizePostgrestFilterValue(data.search.trim(), 100);
 if (safeSearch) {
   const s = `%${safeSearch}%`;
   query = query.or(`ip_address.ilike.${s},user_agent.ilike.${s},signature_hash.ilike.${s}`);
 }
 }

 const { data: logs, count, error } = await query;

 if (error) {
 throw new Error(error.message || "Erro ao buscar logs de consentimento.");
 }

 return {
 logs: logs || [],
 total: count || 0,
 };
 });

// ============================================================
// 6. ADMIN: MÉTRICAS & ESTATÍSTICAS DE CONSENTIMENTO LGPD
// ============================================================

export const PlatformFaqItemSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(3, "Pergunta muito curta"),
  answer: z.string().min(5, "Resposta muito curta"),
  category: z.string().optional().default("geral"),
  is_active: z.boolean().optional().default(true),
  sort_order: z.number().int().optional().default(0),
});

export type PlatformFaqItem = z.infer<typeof PlatformFaqItemSchema>;

const DEFAULT_PLATFORM_FAQ_ITEMS: PlatformFaqItem[] = [
  {
    id: "faq-search-checkout",
    question: "Como funciona a busca e compra de produtos no Waesy?",
    answer:
      "Você pode buscar produtos, serviços, classificados e empresas verificadas na barra de pesquisa (/buscar) filtrando por cidade e categoria. Ao adicionar itens ao carrinho, o checkout consolida o pagamento via PIX, cartão ou saldo $WZ com confirmação vinculada ao seu pedido.",
    category: "compras",
    is_active: true,
    sort_order: 1,
  },
  {
    id: "faq-order-tracking",
    question: "Como acompanho meu pedido, reserva ou viagem?",
    answer:
      "Após finalizar um pedido, você acompanha o status em /conta/pedidos ou pelo link de confirmação do pedido. Para viagens, propostas e vouchers, acesse /conta/viagens ou o portal do viajante enviado pela agência.",
    category: "pedidos",
    is_active: true,
    sort_order: 2,
  },
  {
    id: "faq-waesy-go",
    question: "Como funciona a entrega urbana e o Waesy Go?",
    answer:
      "Lojas parceiras oferecem retirada no local, entrega própria ou entrega via Waesy Go (taxa fixa operacional para o entregador sem comissão abusiva). A cobertura por CEP e prazos aparecem antes da confirmação do pedido.",
    category: "entregas",
    is_active: true,
    sort_order: 3,
  },
  {
    id: "faq-support-rma",
    question: "Como abrir um chamado de suporte ou solicitar troca/reembolso?",
    answer:
      "Clientes autenticados podem abrir e acompanhar chamados em /conta/suporte selecionando o pedido ou loja. Para pedidos com defeito ou devolução, utilize o fluxo de trocas e devoluções nos detalhes do pedido.",
    category: "suporte",
    is_active: true,
    sort_order: 4,
  },
  {
    id: "faq-store-onboarding",
    question: "Como uma empresa ou profissional se cadastra e verifica o CNPJ?",
    answer:
      "Empresas podem iniciar o onboarding em /onboarding/empresa ou reivindicar um perfil no diretório local. Perfis com CNPJ validado exibem selo de verificação e dados oficiais na vitrine pública.",
    category: "empresas",
    is_active: true,
    sort_order: 5,
  },
  {
    id: "faq-developers-mcp",
    question: "Como IAs e desenvolvedores integram com o Waesy?",
    answer:
      "O Waesy expõe descoberta pública via /llms.txt, /api/v1/public/discovery, OpenAPI 3.1 (/api/openapi.json), WebMCP (/api/webmcp.json) e servidor MCP Streamable HTTP JSON-RPC 2.0 em /api/mcp/v1/tools/call. Consulte /docs e /developers.",
    category: "desenvolvedores",
    is_active: true,
    sort_order: 6,
  },
];

export async function resolvePlatformGlobalFaqsServer(includeInactive = false): Promise<PlatformFaqItem[]> {
  try {
    const db = getServerClient();
    const { data: doc } = await db
      .from("legal_documents")
      .select("content_markdown, is_published")
      .eq("slug", "platform-global-faq")
      .maybeSingle();

    if (doc?.content_markdown) {
      const parsed = JSON.parse(doc.content_markdown);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const validItems = parsed
          .map((item, idx) => {
            const check = PlatformFaqItemSchema.safeParse({
              ...item,
              id: item?.id || `faq-${idx + 1}`,
              sort_order: typeof item?.sort_order === "number" ? item.sort_order : idx + 1,
            });
            return check.success ? check.data : null;
          })
          .filter(Boolean) as PlatformFaqItem[];

        if (validItems.length > 0) {
          const sorted = validItems.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
          return includeInactive ? sorted : sorted.filter((i) => i.is_active !== false);
        }
      }
    }
  } catch (err) {
    console.warn("[LegalFunctions] Fallback para DEFAULT_PLATFORM_FAQ_ITEMS:", err);
  }
  return includeInactive ? DEFAULT_PLATFORM_FAQ_ITEMS : DEFAULT_PLATFORM_FAQ_ITEMS.filter((i) => i.is_active !== false);
}

export const listPlatformGlobalFaqs = createServerFn({ method: "GET" }).handler(async () => {
  await requirePlatformAdmin();
  return resolvePlatformGlobalFaqsServer(true);
});

export const savePlatformGlobalFaqs = createServerFn({ method: "POST" })
  .validator(
    z.object({
      items: z.array(PlatformFaqItemSchema).min(1, "Mantenha ao menos 1 pergunta na FAQ Global"),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requirePlatformAdmin();
    const db = getServerClient();
    const normalized = data.items.map((item, idx) => ({
      ...item,
      sort_order: idx + 1,
    }));

    const { data: existing } = await db
      .from("legal_documents")
      .select("id")
      .eq("slug", "platform-global-faq")
      .maybeSingle();

    const serialized = JSON.stringify(normalized, null, 2);
    if (existing?.id) {
      const { error } = await db
        .from("legal_documents")
        .update({
          title: "Central de Ajuda & FAQ Global da Plataforma",
          summary: `${normalized.filter((i) => i.is_active !== false).length} perguntas ativas na FAQ Global (/faq)`,
          content_markdown: serialized,
          version: "2.0",
          is_published: true,
          updated_by: identity.id,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id);
      if (error) throw new Error(error.message || "Erro ao salvar FAQ Global.");
    } else {
      const { error } = await db.from("legal_documents").insert({
        slug: "platform-global-faq",
        title: "Central de Ajuda & FAQ Global da Plataforma",
        category: "faq",
        summary: `${normalized.filter((i) => i.is_active !== false).length} perguntas ativas na FAQ Global (/faq)`,
        content_markdown: serialized,
        version: "2.0",
        is_published: true,
        updated_by: identity.id,
      });
      if (error) throw new Error(error.message || "Erro ao criar FAQ Global.");
    }

    return normalized;
  });

export const getConsentStats = createServerFn({ method: "GET" }).handler(async () => {
 await requirePlatformAdmin();
 const db = getServerClient();

 const [totalRes, cookiesRes, privacyRes, termsRes, authRes] = await Promise.all([
 db.from("legal_terms_acceptances").select("id", { count: "exact", head: true }),
 db.from("legal_terms_acceptances").select("id", { count: "exact", head: true }).eq("term_type", "cookie_policy"),
 db.from("legal_terms_acceptances").select("id", { count: "exact", head: true }).eq("term_type", "privacy_policy"),
 db.from("legal_terms_acceptances").select("id", { count: "exact", head: true }).eq("term_type", "terms_of_service"),
 db.from("legal_terms_acceptances").select("id", { count: "exact", head: true }).not("user_id", "is", null),
 ]);

 return {
 totalAcceptances: totalRes.count || 0,
 cookieAcceptances: cookiesRes.count || 0,
 privacyAcceptances: privacyRes.count || 0,
 termsAcceptances: termsRes.count || 0,
 authenticatedAcceptances: authRes.count || 0,
 };
});
