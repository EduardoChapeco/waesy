import { getNextActiveKey, markKeyError, executeUnifiedAiCall } from "@/services/api-orchestrator.functions";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient, getAnonServerClient } from "@/lib/supabase";
import { getServerIdentity } from "@/lib/server-access";
import { logSystemError } from "@/lib/logger";
import {
  extractJsonFromAiText,
  inferMimeTypeFromFileName,
  normalizeMultimodalMedia,
  parseSupabaseStorageUrl,
} from "@/lib/ai/multimodal-payload";

// Helper para gerar slug único e limpo
function generateSlug(text: string): string {
  const clean = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  return `${clean || "produto"}-${randomSuffix}`;
}

// ---------------------------------------------------------------------------
// 1. Criação e Consulta de Sessões de Onboarding Multimodal
// ---------------------------------------------------------------------------

export const createOnboardingSession = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid().optional(),
      image_urls: z.array(z.string().url()).default([]),
      external_links: z.array(z.string().url()).default([]),
    })
  )
  .handler(async ({ data }) => {
    try {
      const identity = await getServerIdentity();
      const storeId = data.store_id || identity.store_id;
      if (!storeId) {
        throw new Error("Loja ativa obrigatória para iniciar sessão de onboarding.");
      }

      const db = getServerClient();
      const { data: session, error } = await db
        .from("multimodal_onboarding_sessions")
        .insert({
          store_id: storeId,
          status: "uploaded",
          input_sources: {
            image_urls: data.image_urls,
            external_links: data.external_links,
          },
          extracted_products: [],
          extracted_categories: [],
          extracted_business_profile: {},
        })
        .select()
        .single();

      if (error) throw error;
      return { success: true, session };
    } catch (e: unknown) {
      logSystemError({ route: "multimodal-onboarding.createOnboardingSession", error: e });
      throw new Error(e instanceof Error ? e.message : "Erro ao criar sessão de onboarding.");
    }
  });

export const getOnboardingSession = createServerFn({ method: "GET" })
  .validator(z.object({ session_id: z.string().uuid() }))
  .handler(async ({ data: { session_id } }) => {
    try {
      const db = getServerClient();
      const { data: session, error } = await db
        .from("multimodal_onboarding_sessions")
        .select("*")
        .eq("id", session_id)
        .maybeSingle();

      if (error) throw error;
      if (!session) throw new Error("Sessão de onboarding não encontrada.");

      return session;
    } catch (e: unknown) {
      logSystemError({ route: "multimodal-onboarding.getOnboardingSession", error: e });
      throw new Error(e instanceof Error ? e.message : "Erro ao carregar sessão de onboarding.");
    }
  });

// ---------------------------------------------------------------------------
// 2. Extração Multimodal (Agente The Visual Parser)
// ---------------------------------------------------------------------------


async function resolveOnboardingSourceMedia(
  urls: string[],
): Promise<{
  images: Array<{ mimeType: string; base64: string }>;
  allOriginalMedia: Array<{ mimeType: string; base64: string }>;
  extractedText: string;
}> {
  const images: Array<{ mimeType: string; base64: string }> = [];
  const allOriginalMedia: Array<{ mimeType: string; base64: string }> = [];
  const textParts: string[] = [];
  const db = getServerClient();
  const { isMechanicalTextDenseEnough } = await import("./hybrid-document-ocr.server");

  for (const rawUrl of urls.slice(0, 5)) {
    try {
      let base64 = "";
      let mimeType = "";

      if (rawUrl.startsWith("data:")) {
        const norm = normalizeMultimodalMedia({ base64: rawUrl });
        base64 = norm.base64;
        mimeType = norm.mimeType;
      } else if (/^https?:\/\//i.test(rawUrl)) {
        const storageRef = parseSupabaseStorageUrl(rawUrl);
        if (storageRef) {
          const { data: blob } = await db.storage
            .from(storageRef.bucket)
            .download(storageRef.path)
            .catch(() => ({ data: null }));
          if (blob) {
            const buf = Buffer.from(await blob.arrayBuffer());
            base64 = buf.toString("base64");
            mimeType = inferMimeTypeFromFileName(storageRef.path, blob.type);
          }
        }
        if (!base64) {
          const resp = await fetch(rawUrl, { signal: AbortSignal.timeout(25000) });
          if (resp.ok) {
            const buf = Buffer.from(await resp.arrayBuffer());
            base64 = buf.toString("base64");
            mimeType = inferMimeTypeFromFileName(rawUrl, resp.headers.get("content-type") || undefined);
          }
        }
      }

      if (!base64) continue;
      const norm = normalizeMultimodalMedia({ base64, mimeType });
      allOriginalMedia.push({ mimeType: norm.mimeType, base64: norm.base64 });
      if (norm.isPdf) {
        const { extractDocumentMechanically } = await import("./mechanical-document-extractor.server");
        const mech = await extractDocumentMechanically({
          base64: norm.base64,
          mimeType: "application/pdf",
          name: norm.filename,
        });
        if (isMechanicalTextDenseEnough(mech, 30)) {
          textParts.push(mech.text.trim());
        } else {
          if (mech.text && mech.text.trim().length >= 20) {
            textParts.push(mech.text.trim());
          }
          images.push({ mimeType: "application/pdf", base64: norm.base64 });
        }
      } else {
        images.push({ mimeType: norm.mimeType, base64: norm.base64 });
      }
    } catch {
      // ignora fonte ilegível e continua com as demais
    }
  }

  return {
    images: images.slice(0, 6),
    allOriginalMedia: allOriginalMedia.slice(0, 6),
    extractedText: textParts.join("\n\n").slice(0, 30000),
  };
}

/**
 * Extração de Cardápio/Catálogo via IA Real Multimodal (OpenRouter / Groq / Gemini / OpenAI)
 */
async function extractMenuWithRealAI(
  imageUrls: string[],
  textHint?: string
): Promise<{ categories: string[]; products: any[]; business_profile: any } | null> {
  const systemInstruction = `Você é o Agente The Visual Parser da Plataforma Waesy.
Sua missão é ler e transcrever com máxima precisão fotos ou PDFs de cardápio, listas de preços ou descrições em JSON estruturado:
{
  "categories": ["Entradas", "Pratos Principais", "Bebidas", "Sobremesas"],
  "business_profile": {
    "extracted_niche": "Gastronomia & Restaurante",
    "estimated_ticket_average_cents": 4500,
    "currency": "BRL"
  },
  "products": [
    {
      "name": "Nome do item",
      "category": "Nome da categoria",
      "description": "Descrição detalhada",
      "price_cents": 4500,
      "compare_at_cents": null,
      "portion": "Individual",
      "dietary_tags": ["Sem Glúten"],
      "confidence": 0.96
    }
  ]
}`;

  const resolvedMedia = await resolveOnboardingSourceMedia(imageUrls);
  const combinedHint = [textHint, resolvedMedia.extractedText].filter(Boolean).join("\n\n").trim();

  if (resolvedMedia.images.length === 0 && !combinedHint) {
    return null;
  }

  const prompt = `Analise os documentos/imagens anexados deste cardápio/catálogo:
Pistas textuais / OCR bruto: ${combinedHint || "Leia diretamente das imagens/PDFs anexados."}
Extraia todos os itens, preços em centavos (ex: R$ 45,00 -> 4500) e organize por categorias.`;

  const { LARGE_FAST_TEXT_THRESHOLD_CHARS } = await import("./hybrid-document-ocr.server");
  const { sanitizeOcrPayloadDeep } = await import("@/lib/ai/ocr-payload-sanitizer");

  const runParseAttempt = async (
    visionPayloads: Array<{ mimeType: string; base64: string }>,
  ) => {
    const isVision = visionPayloads.length > 0;
    const aiResult = await executeUnifiedAiCall({
      systemPrompt: systemInstruction,
      userPrompt: prompt,
      images: visionPayloads,
      taskType: isVision ? "ocr" : "fast_json",
      preferredProvider: isVision ? "gemini" : "groq",
      feature: "multimodal_onboarding_menu_ocr",
      responseFormat: "json_object",
      expectJson: true,
      temperature: 0.1,
    });
    const rawParsed =
      aiResult.parsedJson ??
      extractJsonFromAiText(aiResult.content || aiResult.text || "");
    const parsed = (rawParsed && typeof rawParsed === "object" ? sanitizeOcrPayloadDeep(rawParsed) : null) as any;
    return { aiResult, parsed };
  };

  try {
    const initialVisionPayloads =
      resolvedMedia.images.length > 0
        ? resolvedMedia.images
        : combinedHint.length > LARGE_FAST_TEXT_THRESHOLD_CHARS &&
            resolvedMedia.allOriginalMedia.length > 0
          ? resolvedMedia.allOriginalMedia
          : [];
    let attempt = await runParseAttempt(initialVisionPayloads).catch(() => null);
    // Fallback híbrido: se Camada 2 texto retornou 0 produtos ou falhou e temos mídia original, escala para Visão IA
    if (
      (!attempt?.parsed || !Array.isArray(attempt.parsed.products) || attempt.parsed.products.length === 0) &&
      initialVisionPayloads.length === 0 &&
      resolvedMedia.allOriginalMedia.length > 0
    ) {
      attempt = await runParseAttempt(resolvedMedia.allOriginalMedia).catch(() => null);
    }

    const parsed = attempt?.parsed;
    const aiResult = attempt?.aiResult;
    if (aiResult && parsed && parsed.products && Array.isArray(parsed.products) && parsed.products.length > 0) {
      return {
        categories: parsed.categories || ["Geral"],
        products: parsed.products.map((p: any, idx: number) => ({
          temp_id: `prod_${Date.now()}_${idx + 1}`,
          name: p.name || "Item sem título",
          category: p.category || "Geral",
          description: p.description || "",
          price_cents: Number.isFinite(Number(p.price_cents)) ? Number(p.price_cents) : null,
          compare_at_cents: p.compare_at_cents ? Number(p.compare_at_cents) : null,
          portion: p.portion || "Individual",
          dietary_tags: Array.isArray(p.dietary_tags) ? p.dietary_tags : [],
          confidence: p.confidence || 0.95,
        })),
        business_profile: {
          extracted_niche: parsed.business_profile?.extracted_niche || null,
          estimated_ticket_average_cents: Number.isFinite(Number(parsed.business_profile?.estimated_ticket_average_cents))
            ? Number(parsed.business_profile.estimated_ticket_average_cents)
            : null,
          currency: parsed.business_profile?.currency || null,
          visual_parser_model: `${aiResult.provider}/${aiResult.model}`,
          ocr_confidence_overall: typeof parsed.business_profile?.ocr_confidence_overall === "number"
            ? parsed.business_profile.ocr_confidence_overall
            : null,
        },
      };
    }
  } catch (e: any) {
    console.warn("[multimodal-onboarding] Falha na extração de IA via pool:", e.message);
  }

  return null;
}

export const parseMenuImagesMultimodal = createServerFn({ method: "POST" })
  .validator(
    z.object({
      session_id: z.string().uuid(),
      ocr_text_hint: z.string().optional(),
    })
  )
  .handler(async ({ data: { session_id, ocr_text_hint } }) => {
    try {
      const db = getServerClient();
      const { data: session, error: sessErr } = await db
        .from("multimodal_onboarding_sessions")
        .select("*")
        .eq("id", session_id)
        .single();

      if (sessErr || !session) throw new Error("Sessão não encontrada.");

      // Atualiza status para processando visão
      await db
        .from("multimodal_onboarding_sessions")
        .update({ status: "processing_vision", updated_at: new Date().toISOString() })
        .eq("id", session_id);

      // ── Agente The Visual Parser: Extração Estruturada e Semântica com IA Real ──
      const inputImages: string[] = (session.input_sources as any)?.image_urls || [];
      const aiExtraction = await extractMenuWithRealAI(inputImages, ocr_text_hint);

      if (!aiExtraction || !aiExtraction.products || aiExtraction.products.length === 0) {
        throw new Error("A visão computacional não identificou itens ou cardápio legível nas imagens fornecidas. Por favor envie imagens com melhor resolução ou iluminação.");
      }

      const extractedProducts = aiExtraction.products;
      const extractedCategories: string[] = aiExtraction.categories && aiExtraction.categories.length > 0
        ? aiExtraction.categories
        : Array.from(new Set(extractedProducts.map((p) => p.category).filter(Boolean) as string[]));

      const businessProfile = aiExtraction.business_profile || {
        extracted_niche: null,
        estimated_ticket_average_cents: null,
        currency: null,
        visual_parser_model: null,
        ocr_confidence_overall: null,
      };

      // Grava no banco remoto
      const { data: updated, error: updErr } = await db
        .from("multimodal_onboarding_sessions")
        .update({
          status: "extracted",
          extracted_categories: extractedCategories,
          extracted_products: extractedProducts,
          extracted_business_profile: businessProfile,
          updated_at: new Date().toISOString(),
        })
        .eq("id", session_id)
        .select()
        .single();

      if (updErr) throw updErr;

      return {
        success: true,
        session: updated,
      };
    } catch (e: unknown) {
      logSystemError({ route: "multimodal-onboarding.parseMenuImagesMultimodal", error: e });
      throw new Error(e instanceof Error ? e.message : "Erro ao processar visão multimodal.");
    }
  });

// ---------------------------------------------------------------------------
// 3. Human-in-the-Loop: Aprovação em Lote & Inserção na Tabela Products
// ---------------------------------------------------------------------------

export const approveOnboardingProducts = createServerFn({ method: "POST" })
  .validator(
    z.object({
      session_id: z.string().uuid().optional(),
      approved_products: z.array(
        z.object({
          name: z.string().min(1),
          category: z.string().default("Geral"),
          description: z.string().optional().nullable(),
          price_cents: z.number().int().min(0),
          compare_at_cents: z.number().int().nullable().optional(),
          dietary_tags: z.array(z.string()).default([]),
          image_url: z.string().optional().nullable(),
        })
      ),
    })
  )
  .handler(async ({ data: { session_id, approved_products } }) => {
    try {
      const identity = await getServerIdentity();
      const db = getServerClient();

      let storeId = identity.store_id;
      if (session_id) {
        const { data: session } = await db
          .from("multimodal_onboarding_sessions")
          .select("store_id")
          .eq("id", session_id)
          .maybeSingle();

        if (session?.store_id) {
          storeId = session.store_id;
        }
      }

      let insertedCount = 0;
      for (const item of approved_products) {
        const slug = generateSlug(item.name);
        const { error: insErr } = await db.from("products").insert({
          store_id: storeId,
          title: item.name,
          slug,
          description: item.description || "",
          price_cents: item.price_cents,
          compare_at_cents: item.compare_at_cents || null,
          status: "active",
          is_physical: true,
          attributes: {
            category: item.category,
            dietary_tags: item.dietary_tags,
            imported_via: "multimodal_onboarding",
            session_id,
          },
        });

        if (!insErr) {
          insertedCount++;
        } else {
          console.warn("[onboarding] Aviso ao inserir produto:", insErr.message);
        }
      }

      // Atualiza status da sessão para aplicado
      if (session_id) {
        await db
          .from("multimodal_onboarding_sessions")
          .update({
            status: "applied",
            applied_products_count: insertedCount,
            updated_at: new Date().toISOString(),
          })
          .eq("id", session_id);
      }

      return {
        success: true,
        applied_products_count: insertedCount,
      };
    } catch (e: unknown) {
      logSystemError({ route: "multimodal-onboarding.approveOnboardingProducts", error: e });
      throw new Error(e instanceof Error ? e.message : "Erro ao aprovar produtos do onboarding.");
    }
  });

// ---------------------------------------------------------------------------
// 4. Master Catalog Global: Bipagem, Busca e Importação Instantânea em 1 Clique
// ---------------------------------------------------------------------------

export const searchMasterCatalog = createServerFn({ method: "GET" })
  .validator(
    z.object({
      query: z.string().optional(),
      category: z.string().optional(),
      barcode: z.string().optional(),
      limit: z.number().default(20),
    })
  )
  .handler(async ({ data }) => {
    try {
      const db = getAnonServerClient();
      let queryBuilder = db.from("global_master_catalog").select("*");

      if (data.barcode) {
        queryBuilder = queryBuilder.eq("barcode_ean", data.barcode.trim());
      } else {
        if (data.category && data.category !== "Todas") {
          queryBuilder = queryBuilder.eq("category", data.category);
        }
        if (data.query && data.query.trim().length > 0) {
          queryBuilder = queryBuilder.ilike("name", `%${data.query.trim()}%`);
        }
      }

      const { data: items, error } = await queryBuilder
        .limit(data.limit)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return items || [];
    } catch (e: unknown) {
      logSystemError({ route: "multimodal-onboarding.searchMasterCatalog", error: e });
      return [];
    }
  });

export const importMasterCatalogProduct = createServerFn({ method: "POST" })
  .validator(
    z.object({
      catalog_id: z.string().uuid(),
      price_cents_override: z.number().int().optional(),
      store_id: z.string().uuid().optional(),
    })
  )
  .handler(async ({ data }) => {
    try {
      const identity = await getServerIdentity();
      const storeId = data.store_id || identity.store_id;
      if (!storeId) throw new Error("Loja ativa não selecionada.");

      const db = getServerClient();

      // 1. Busca dados completos do Master Catalog
      const { data: masterItem, error: fetchErr } = await db
        .from("global_master_catalog")
        .select("*")
        .eq("id", data.catalog_id)
        .single();

      if (fetchErr || !masterItem) throw new Error("Item do catálogo mestre não encontrado.");

      // 2. Insere na tabela products da loja
      const slug = generateSlug(masterItem.name);
      const priceCents = data.price_cents_override ?? masterItem.suggested_price_cents ?? null;

      const { data: createdProduct, error: prodErr } = await db
        .from("products")
        .insert({
          store_id: storeId,
          title: masterItem.name,
          slug,
          brand: masterItem.brand_name,
          ean: masterItem.barcode_ean,
          description: masterItem.description || null,
          price_cents: priceCents,
          status: "active",
          is_physical: true,
          attributes: {
            master_catalog_id: masterItem.id,
            category: masterItem.category,
            subcategory: masterItem.subcategory,
            ncm: masterItem.ncm_code,
            cest: masterItem.cest_code,
            tax_group: masterItem.tax_tribute_group,
            unit: masterItem.unit_of_measure,
            image_urls: masterItem.image_urls,
          },
        })
        .select()
        .single();

      if (prodErr) throw prodErr;

      return {
        success: true,
        product: createdProduct,
      };
    } catch (e: unknown) {
      logSystemError({ route: "multimodal-onboarding.importMasterCatalogProduct", error: e });
      throw new Error(e instanceof Error ? e.message : "Erro ao importar produto do catálogo mestre.");
    }
  });

// ---------------------------------------------------------------------------
// 5. Garantia do Modo Tradicional (IA 100% Opcional): Importação Manual / Planilha
// ---------------------------------------------------------------------------

export const importProductsTraditional = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid().optional(),
      products: z.array(
        z.object({
          title: z.string().min(1, "Título é obrigatório"),
          category: z.string().default("Geral"),
          description: z.string().optional().default(""),
          price_cents: z.number().int().min(0),
          compare_at_cents: z.number().int().nullable().optional(),
          brand: z.string().optional(),
          ean: z.string().optional(),
        })
      ),
    })
  )
  .handler(async ({ data }) => {
    try {
      const identity = await getServerIdentity();
      const storeId = data.store_id || identity.store_id;
      if (!storeId) throw new Error("Loja ativa obrigatória.");

      const db = getServerClient();
      let count = 0;

      for (const item of data.products) {
        const slug = generateSlug(item.title);
        const { error } = await db.from("products").insert({
          store_id: storeId,
          title: item.title,
          slug,
          description: item.description,
          price_cents: item.price_cents,
          compare_at_cents: item.compare_at_cents || null,
          brand: item.brand || null,
          ean: item.ean || null,
          status: "active",
          is_physical: true,
          attributes: {
            category: item.category,
            imported_via: "traditional_spreadsheet",
          },
        });
        if (!error) count++;
      }

      return {
        success: true,
        imported_count: count,
      };
    } catch (e: unknown) {
      logSystemError({ route: "multimodal-onboarding.importProductsTraditional", error: e });
      throw new Error(e instanceof Error ? e.message : "Erro na importação manual tradicional.");
    }
  });

// ---------------------------------------------------------------------------
// 6. Universal Builder: Geração Automática de Vitrine Inicial a partir do Onboarding
// ---------------------------------------------------------------------------

export async function executeGenerateStorefrontFromOnboarding(
  db: any,
  params: { store_id: string; session_id: string }
) {
  const { store_id, session_id } = params;

  // 1. Busca sessão do onboarding
  const { data: session } = await db
    .from("multimodal_onboarding_sessions")
    .select("*")
    .eq("id", session_id)
    .single();

  const businessProfile = session?.extracted_business_profile || {};
  const niche = businessProfile.extracted_niche || "Gastronomia & Comércio";
  const title = `Catálogo Online - ${niche}`;

  // 2. Busca ou cria experience_document para storefront 'home'
  let documentId: string;
  const { data: existingDoc } = await db
    .from("experience_documents")
    .select("id")
    .eq("store_id", store_id)
    .eq("slug", "home")
    .eq("document_type", "storefront")
    .maybeSingle();

  if (existingDoc?.id) {
    documentId = existingDoc.id;
  } else {
    const { data: newDoc, error: docErr } = await db
      .from("experience_documents")
      .insert({
        store_id,
        title,
        slug: "home",
        document_type: "storefront",
        is_active: true,
        seo_metadata: {
          title,
          description: "Catálogo e vitrine digital oficial gerada por onboarding multimodal.",
        },
      })
      .select("id")
      .single();

    if (docErr) throw docErr;
    documentId = newDoc.id;
  }

  // 3. Busca ou cria experience_versions
  let versionId: string;
  const { data: existingVer } = await db
    .from("experience_versions")
    .select("id")
    .eq("document_id", documentId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existingVer?.id) {
    versionId = existingVer.id;
  } else {
    const { data: newVer, error: verErr } = await db
      .from("experience_versions")
      .insert({
        document_id: documentId,
        version_number: 1,
        status: "published",
      })
      .select("id")
      .single();

    if (verErr) throw verErr;
    versionId = newVer.id;
  }

  // 4. Busca produtos da loja
  const { data: products } = await db
    .from("products")
    .select("id, title, price_cents, description, slug")
    .eq("store_id", store_id)
    .limit(8);

  // 5. Cria os nós iniciais da vitrine se não existirem
  const { count: nodesCount } = await db
    .from("experience_nodes")
    .select("*", { count: "exact", head: true })
    .eq("version_id", versionId);

  if (!nodesCount || nodesCount === 0) {
    await db.from("experience_nodes").insert([
      {
        version_id: versionId,
        node_type: "block",
        block_type: "hero_banner",
        sort_order: 1,
        content: {
          headline: title,
          subheadline: "Produtos selecionados com garantia de procedência e entrega.",
          cta_text: "Ver Cardápio",
        },
        design_tokens: {
          padding_y: "py-12",
          background_color: "bg-background",
        },
      },
      {
        version_id: versionId,
        node_type: "block",
        block_type: "product_grid",
        sort_order: 2,
        content: {
          section_title: "Destaques do Cardápio",
          product_ids: (products || []).map((p: any) => p.id),
        },
        design_tokens: {
          columns: 4,
          gap: "gap-6",
        },
      },
    ]);
  }

  return {
    success: true,
    documentId,
    versionId,
    slug: "home",
    productsCount: (products || []).length,
  };
}

export const generateStorefrontFromOnboarding = createServerFn({ method: "POST" })
  .validator(
    z.object({
      session_id: z.string().uuid(),
      store_id: z.string().uuid().optional(),
    })
  )
  .handler(async ({ data }) => {
    try {
      const identity = await getServerIdentity();
      const storeId = data.store_id || identity.store_id;
      if (!storeId) throw new Error("Loja ativa obrigatória.");
      const db = getServerClient();
      return await executeGenerateStorefrontFromOnboarding(db, {
        store_id: storeId,
        session_id: data.session_id,
      });
    } catch (e: unknown) {
      logSystemError({ route: "multimodal-onboarding.generateStorefrontFromOnboarding", error: e });
      throw new Error(e instanceof Error ? e.message : "Erro ao gerar vitrine a partir do onboarding.");
    }
  });
