/**
 * store-knowledge.functions.ts — BFF Server Functions para Base de Conhecimento RAG,
 * Sincronização de Fontes Nativas, Busca Híbrida e Estúdio/Simulador de Agentes IA.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess, STAFF_ROLES } from "@/lib/server-access";
import { generateBatchEmbeddings } from "@/services/ai-embedding-client";
import { executeUnifiedAiCall } from "@/services/api-orchestrator.functions";
import { validateBrandSourceUrl } from "@/lib/brand-source-url";
import { safeEdgeFetch } from "@/lib/safe-edge-fetch";
import {
  buildOperationalStoreAiBrief,
  chunkKnowledgeText,
  computeContentHashHex,
  formatWorkingHoursSummary,
  searchStoreKnowledgeHybridServer,
  type StoreKnowledgeHit,
} from "@/services/store-knowledge.server";
import { buildVisualBlocksForSdrContext } from "@/lib/ai/visual-blocks";

export const KnowledgeSourceTypeSchema = z.enum([
  "manual",
  "faq",
  "policy",
  "catalog",
  "tourism",
  "pdf",
  "url",
]);

export type KnowledgeSourceType = z.infer<typeof KnowledgeSourceTypeSchema>;

export interface StoreKnowledgeDocumentDTO {
  id: string;
  store_id: string;
  title: string;
  source_type: KnowledgeSourceType;
  source_ref: string | null;
  status: "pending" | "indexing" | "ready" | "failed" | "archived";
  version: number;
  content_preview: string;
  chunk_count: number;
  metadata_json: Record<string, Json | undefined>;
  created_at: string;
  updated_at: string;
}

const UpsertStoreKnowledgeDocumentSchema = z.object({
  id: z.string().uuid().optional(),
  storeId: z.string().uuid().optional(),
  title: z.string().trim().min(2, "Título obrigatório").max(180),
  source_type: KnowledgeSourceTypeSchema.default("manual"),
  source_ref: z.string().max(500).optional().nullable(),
  content: z.string().trim().min(10, "Conteúdo mínimo de 10 caracteres").max(60_000),
});

type UpsertStoreKnowledgeDocumentInput = z.input<typeof UpsertStoreKnowledgeDocumentSchema>;

function resolveAuthorizedStoreId(
  identity: Awaited<ReturnType<typeof getServerIdentity>>,
  requestedStoreId?: string | null,
): string {
  if (!identity?.id) {
    throw new Error("Autenticação obrigatória.");
  }
  const targetStoreId =
    requestedStoreId && identity.role === "platform_admin"
      ? requestedStoreId
      : requestedStoreId || identity.store_id || identity.memberships?.[0]?.store_id;
  if (!targetStoreId) {
    throw new Error("Empresa não identificada no workspace atual.");
  }
  assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
  return targetStoreId;
}

async function indexDocumentChunks(params: {
  db: any;
  storeId: string;
  documentId: string;
  content: string;
  title: string;
  sourceType: KnowledgeSourceType;
  userId?: string | null;
}): Promise<{ chunkCount: number; embeddingProvider: string }> {
  const chunks = chunkKnowledgeText(params.content, 900, 120);
  if (chunks.length === 0) {
    throw new Error("Conteúdo vazio após normalização.");
  }

  let embeddings: Array<number[] | null> = new Array(chunks.length).fill(null);
  let embeddingProvider = "none";

  try {
    const embRes = await generateBatchEmbeddings({
      texts: chunks,
      taskType: "RETRIEVAL_DOCUMENT",
      authContext: {
        userId: params.userId || undefined,
        storeId: params.storeId,
      },
    });
    if (Array.isArray(embRes?.embeddings) && embRes.embeddings.length === chunks.length) {
      embeddings = embRes.embeddings;
      embeddingProvider = embRes.provider || "none";
    }
  } catch {
    // Degradação graciosa: FTS português continua 100% operacional sem chave de embedding
  }

  await params.db
    .from("store_knowledge_chunks")
    .delete()
    .eq("document_id", params.documentId)
    .eq("store_id", params.storeId);

  const chunkRows = chunks.map((text, idx) => ({
    store_id: params.storeId,
    document_id: params.documentId,
    chunk_index: idx,
    content: text,
    metadata_json: {
      title: params.title,
      source_type: params.sourceType,
      embedding_provider: embeddingProvider,
    },
    embedding: embeddings[idx] ? (JSON.stringify(embeddings[idx]) as any) : null,
  }));

  const { error: insertErr } = await params.db
    .from("store_knowledge_chunks")
    .insert(chunkRows);

  if (insertErr) {
    throw new Error(`Erro ao gravar fragmentos RAG: ${insertErr.message}`);
  }

  return { chunkCount: chunkRows.length, embeddingProvider };
}

export const listStoreKnowledgeDocumentsFn = createServerFn({ method: "GET" })
  .validator((d: unknown) =>
    z.object({ storeId: z.string().uuid().optional() }).optional().parse(d),
  )
  .handler(async ({ data }): Promise<StoreKnowledgeDocumentDTO[]> => {
    const identity = await getServerIdentity();
    const storeId = resolveAuthorizedStoreId(identity, data?.storeId);
    const db = getServerClient();

    const { data: docs, error } = await db
      .from("store_knowledge_documents")
      .select("id, store_id, title, source_type, source_ref, status, version, metadata_json, created_at, updated_at")
      .eq("store_id", storeId)
      .neq("status", "archived")
      .order("updated_at", { ascending: false })
      .limit(100);

    if (error) {
      throw new Error(`Falha ao listar documentos de conhecimento: ${error.message}`);
    }

    const docIds = (docs || []).map((d: any) => d.id).filter(Boolean);
    const chunkCountMap = new Map<string, number>();
    const previewMap = new Map<string, string>();

    if (docIds.length > 0) {
      try {
        const { data: chunks } = await db
          .from("store_knowledge_chunks")
          .select("document_id, chunk_index, content")
          .eq("store_id", storeId)
          .in("document_id", docIds)
          .order("chunk_index", { ascending: true });

        for (const ch of chunks || []) {
          const dId = String((ch as any).document_id);
          chunkCountMap.set(dId, (chunkCountMap.get(dId) || 0) + 1);
          if (!previewMap.has(dId) && typeof (ch as any).content === "string") {
            previewMap.set(dId, (ch as any).content.slice(0, 240));
          }
        }
      } catch {
        // Segue com contagem 0 se tabela de chunks falhar
      }
    }

    return (docs || []).map((d: any) => {
      const meta = (
        d.metadata_json && typeof d.metadata_json === "object" && !Array.isArray(d.metadata_json)
          ? d.metadata_json
          : {}
      ) as Record<string, Json | undefined>;
      return {
        id: String(d.id),
        store_id: String(d.store_id),
        title: String(d.title || "Documento"),
        source_type: (d.source_type || "manual") as KnowledgeSourceType,
        source_ref: d.source_ref || null,
        status: d.status || "ready",
        version: Number(d.version || 1),
        content_preview:
          typeof meta.raw_preview === "string"
            ? meta.raw_preview
            : previewMap.get(String(d.id)) || "",
        chunk_count: chunkCountMap.get(String(d.id)) ?? Number(meta.chunk_count || 0),
        metadata_json: meta,
        created_at: d.created_at,
        updated_at: d.updated_at,
      };
    });
  });

async function internalUpsertStoreKnowledgeDocument(
  db: ReturnType<typeof getServerClient>,
  identity: Awaited<ReturnType<typeof getServerIdentity>>,
  rawInput: UpsertStoreKnowledgeDocumentInput,
): Promise<StoreKnowledgeDocumentDTO> {
  const data = UpsertStoreKnowledgeDocumentSchema.parse(rawInput);
  const storeId = resolveAuthorizedStoreId(identity, data.storeId);
  const nowIso = new Date().toISOString();
  const contentHash = await computeContentHashHex(data.content);

  let docId = data.id || null;
  let nextVersion = 1;

  if (!docId && data.source_ref) {
    const { data: existingByRef } = await db
      .from("store_knowledge_documents")
      .select("id, version")
      .eq("store_id", storeId)
      .eq("source_ref", data.source_ref)
      .maybeSingle();
    if (existingByRef?.id) {
      docId = String(existingByRef.id);
      nextVersion = Number(existingByRef.version || 1) + 1;
    }
  } else if (docId) {
    const { data: existingById } = await db
      .from("store_knowledge_documents")
      .select("id, version")
      .eq("id", docId)
      .eq("store_id", storeId)
      .maybeSingle();
    if (!existingById?.id) {
      throw new Error("Documento não encontrado nesta empresa.");
    }
    nextVersion = Number(existingById.version || 1) + 1;
  }

  const baseMetadata: Record<string, Json | undefined> = {
    raw_preview: data.content.slice(0, 240),
    char_length: data.content.length,
  };

  const baseDocPayload = {
    store_id: storeId,
    title: data.title,
    source_type: data.source_type,
    source_ref: data.source_ref || null,
    status: "indexing" as const,
    version: nextVersion,
    content_hash: contentHash,
    metadata_json: baseMetadata,
    created_by: identity.id,
    updated_at: nowIso,
  };

  let savedDoc: any;
  if (docId) {
    const { data: updated, error: updErr } = await db
      .from("store_knowledge_documents")
      .update(baseDocPayload)
      .eq("id", docId)
      .eq("store_id", storeId)
      .select("*")
      .single();
    if (updErr || !updated) {
      throw new Error(`Falha ao atualizar documento: ${updErr?.message || "erro"}`);
    }
    savedDoc = updated;
  } else {
    const { data: inserted, error: insErr } = await db
      .from("store_knowledge_documents")
      .insert({ ...baseDocPayload, created_at: nowIso })
      .select("*")
      .single();
    if (insErr || !inserted) {
      throw new Error(`Falha ao criar documento: ${insErr?.message || "erro"}`);
    }
    savedDoc = inserted;
    docId = String(inserted.id);
  }

  try {
    const indexed = await indexDocumentChunks({
      db,
      storeId,
      documentId: docId,
      content: data.content,
      title: data.title,
      sourceType: data.source_type,
      userId: identity.id,
    });

    const finalMeta: Record<string, Json | undefined> = {
      ...baseMetadata,
      chunk_count: indexed.chunkCount,
      embedding_provider: indexed.embeddingProvider,
    };

    const { data: readyDoc } = await db
      .from("store_knowledge_documents")
      .update({
        status: "ready",
        metadata_json: finalMeta,
        updated_at: new Date().toISOString(),
      })
      .eq("id", docId)
      .eq("store_id", storeId)
      .select("*")
      .single();

    const finalRow = readyDoc || savedDoc;
    return {
      id: String(finalRow.id),
      store_id: storeId,
      title: String(finalRow.title),
      source_type: finalRow.source_type,
      source_ref: finalRow.source_ref || null,
      status: "ready",
      version: Number(finalRow.version || nextVersion),
      content_preview: data.content.slice(0, 240),
      chunk_count: indexed.chunkCount,
      metadata_json: finalMeta,
      created_at: finalRow.created_at,
      updated_at: finalRow.updated_at,
    };
  } catch (err: any) {
    await db
      .from("store_knowledge_documents")
      .update({ status: "failed", updated_at: new Date().toISOString() })
      .eq("id", docId)
      .eq("store_id", storeId);
    throw err;
  }
}

export const upsertStoreKnowledgeDocumentFn = createServerFn({ method: "POST" })
  .validator((d: unknown) => UpsertStoreKnowledgeDocumentSchema.parse(d))
  .handler(async ({ data }): Promise<StoreKnowledgeDocumentDTO> => {
    const identity = await getServerIdentity();
    const db = getServerClient();
    return internalUpsertStoreKnowledgeDocument(db, identity, data);
  });

export const importKnowledgeFromUrlFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        storeId: z.string().uuid().optional(),
        url: z.string().url("URL inválida"),
        title: z.string().max(180).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<StoreKnowledgeDocumentDTO> => {
    const identity = await getServerIdentity();
    const storeId = resolveAuthorizedStoreId(identity, data.storeId);

    let targetUrl = data.url.trim();
    if (!/^https?:\/\//i.test(targetUrl)) targetUrl = `https://${targetUrl}`;
    targetUrl = validateBrandSourceUrl(targetUrl).toString();

    const res = await safeEdgeFetch(targetUrl, {
      maxRedirects: 3,
      validateUrl: validateBrandSourceUrl,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; Waesy-KnowledgeBot/2.0; +https://usewaesy.com)",
        Accept: "text/html,text/plain,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      throw new Error(`A página respondeu com HTTP ${res.status}.`);
    }

    const rawText = (await res.text()).slice(0, 1_000_000);
    const pageTitle =
      data.title?.trim() ||
      (rawText.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || new URL(targetUrl).hostname).trim();

    const cleanText = rawText
      .replace(/<(script|style|noscript|svg|iframe|nav|footer)[^>]*>[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;|&#160;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 35_000);

    if (cleanText.length < 30) {
      throw new Error("A URL não retornou conteúdo textual suficiente para indexação.");
    }

    const db = getServerClient();
    return await internalUpsertStoreKnowledgeDocument(db, identity, {
      storeId,
      title: pageTitle.slice(0, 180),
      source_type: "url",
      source_ref: targetUrl,
      content: cleanText,
    });
  });

export const deleteStoreKnowledgeDocumentFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ id: z.string().uuid(), storeId: z.string().uuid().optional() }).parse(d),
  )
  .handler(async ({ data }): Promise<{ success: boolean }> => {
    const identity = await getServerIdentity();
    const storeId = resolveAuthorizedStoreId(identity, data.storeId);
    const db = getServerClient();

    const { error } = await db
      .from("store_knowledge_documents")
      .delete()
      .eq("id", data.id)
      .eq("store_id", storeId);

    if (error) {
      throw new Error(`Falha ao excluir documento: ${error.message}`);
    }
    return { success: true };
  });

export const syncNativeStoreKnowledgeFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ storeId: z.string().uuid().optional() }).optional().parse(d),
  )
  .handler(async ({ data }): Promise<{ syncedCount: number; documents: StoreKnowledgeDocumentDTO[] }> => {
    const identity = await getServerIdentity();
    const storeId = resolveAuthorizedStoreId(identity, data?.storeId);
    const db = getServerClient();

    const [{ data: store }, { data: products }, { data: tourism }, { data: services }, { data: classifieds }] =
      await Promise.all([
        db
          .from("stores")
          .select("id, name, description, phone, email, address, city, state, zip_code, payment_instructions, settings")
          .eq("id", storeId)
          .single(),
        Promise.resolve(
          db
            .from("products")
            .select("title, description, price_cents, brand")
            .eq("store_id", storeId)
            .in("status", ["active", "published"])
            .limit(30),
        ).catch(() => ({ data: [] })),
        Promise.resolve(
          db
            .from("tourism_experiences")
            .select("title, destination, location, category, price_cents, departure_date, return_date, available_seats")
            .eq("store_id", storeId)
            .limit(30),
        ).catch(() => ({ data: [] })),
        Promise.resolve(
          db
            .from("booking_services")
            .select("title, description, price_cents, duration_minutes, modality")
            .eq("store_id", storeId)
            .eq("status", "active")
            .limit(30),
        ).catch(() => ({ data: [] })),
        Promise.resolve(
          db
            .from("classifieds")
            .select("title, content, price_cents, category, city")
            .eq("store_id", storeId)
            .in("status", ["active", "published"])
            .limit(20),
        ).catch(() => ({ data: [] })),
      ]);

    if (!store) throw new Error("Empresa não encontrada.");
    const settings = (store.settings && typeof store.settings === "object" ? store.settings : {}) as Record<string, any>;
    const syncedDocs: StoreKnowledgeDocumentDTO[] = [];

    const hoursSummary = formatWorkingHoursSummary(
      settings.working_hours || settings.business_hours || settings.opening_hours,
    );
    const policies = (settings.policies || {}) as Record<string, any>;

    const institutionalSections = [
      `Empresa: ${store.name}`,
      store.description ? `Descrição: ${store.description}` : null,
      [store.address, store.city, store.state, store.zip_code].filter(Boolean).length > 0
        ? `Endereço: ${[store.address, store.city, store.state, store.zip_code].filter(Boolean).join(", ")}`
        : null,
      store.phone ? `Telefone / WhatsApp: ${store.phone}` : null,
      store.email ? `E-mail: ${store.email}` : null,
      hoursSummary ? `Horários de Funcionamento: ${hoursSummary}` : null,
      store.payment_instructions ? `Instruções de Pagamento: ${store.payment_instructions}` : null,
      policies.return_policy ? `Política de Trocas e Devoluções: ${policies.return_policy}` : null,
      policies.cancellation_policy ? `Política de Cancelamento: ${policies.cancellation_policy}` : null,
      policies.quotation_policy ? `Política de Cotações: ${policies.quotation_policy}` : null,
      policies.boarding_rules ? `Regras de Embarque e Documentação: ${policies.boarding_rules}` : null,
      policies.terms ? `Termos de Atendimento: ${policies.terms}` : null,
    ].filter(Boolean) as string[];

    if (institutionalSections.length >= 2) {
      const doc = await internalUpsertStoreKnowledgeDocument(db, identity, {
        storeId,
        title: "Horários, Contato e Políticas Oficiais",
        source_type: "policy",
        source_ref: "native:policies",
        content: institutionalSections.join("\n\n"),
      });
      syncedDocs.push(doc);
    }

    const formatPrice = (cents: unknown) =>
      typeof cents === "number" && cents > 0
        ? `R$ ${(cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
        : "Sob consulta";

    const catalogLines: string[] = [
      ...((tourism || []) as any[]).map(
        (t) =>
          `[Turismo] ${t.title} — Destino: ${t.destination || t.location || "Consultar"} — Valor: ${formatPrice(t.price_cents)}${t.departure_date ? ` — Saída: ${t.departure_date}` : ""}${typeof t.available_seats === "number" ? ` — Vagas: ${t.available_seats}` : ""}`,
      ),
      ...((services || []) as any[]).map(
        (s) =>
          `[Serviço] ${s.title} — ${formatPrice(s.price_cents)}${s.duration_minutes ? ` (${s.duration_minutes} min)` : ""}${s.description ? ` — ${String(s.description).slice(0, 180)}` : ""}`,
      ),
      ...((products || []) as any[]).map(
        (p) =>
          `[Produto] ${p.title} — ${formatPrice(p.price_cents)}${p.brand ? ` (${p.brand})` : ""}${p.description ? ` — ${String(p.description).slice(0, 180)}` : ""}`,
      ),
      ...((classifieds || []) as any[]).map(
        (c) =>
          `[Anúncio] ${c.title} — ${formatPrice(c.price_cents)}${c.city ? ` (${c.city})` : ""}${c.content ? ` — ${String(c.content).slice(0, 180)}` : ""}`,
      ),
    ];

    if (catalogLines.length > 0) {
      const doc = await internalUpsertStoreKnowledgeDocument(db, identity, {
        storeId,
        title: "Catálogo e Ofertas Ativas da Empresa",
        source_type: "catalog",
        source_ref: "native:catalog",
        content: catalogLines.join("\n"),
      });
      syncedDocs.push(doc);
    }

    return { syncedCount: syncedDocs.length, documents: syncedDocs };
  });

export const testStoreKnowledgeSearchFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        storeId: z.string().uuid().optional(),
        query: z.string().trim().min(2).max(500),
        limit: z.number().int().min(1).max(10).default(5),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<{ hits: StoreKnowledgeHit[] }> => {
    const identity = await getServerIdentity();
    const storeId = resolveAuthorizedStoreId(identity, data.storeId);
    const db = getServerClient();

    const hits = await searchStoreKnowledgeHybridServer(db, {
      storeId,
      queryText: data.query,
      matchCount: data.limit,
    });
    return { hits };
  });

export const getAiAgentStudioBundleFn = createServerFn({ method: "GET" })
  .validator((d: unknown) =>
    z.object({ storeId: z.string().uuid().optional() }).optional().parse(d),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = resolveAuthorizedStoreId(identity, data?.storeId);
    const db = getServerClient();

    const [templatesRes, docsRes, tracesRes] = await Promise.all([
      Promise.resolve(
        db
          .from("whatsapp_smart_templates")
          .select("id, slug, name, category, meta_status, body_template")
          .eq("store_id", storeId)
          .eq("is_active", true)
          .order("updated_at", { ascending: false })
          .limit(30),
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        db
          .from("store_knowledge_documents")
          .select("id, title, source_type, status")
          .eq("store_id", storeId)
          .neq("status", "archived")
          .order("updated_at", { ascending: false })
          .limit(40),
      ).catch(() => ({ data: [] })),
      Promise.resolve(
        db
          .from("ai_decision_traces")
          .select("id, turn_id, intent, fsm_state_before, fsm_state_after, confidence, handoff_triggered, created_at")
          .eq("store_id", storeId)
          .order("created_at", { ascending: false })
          .limit(25),
      ).catch(() => ({ data: [] })),
    ]);

    return {
      templates: Array.isArray((templatesRes as any)?.data) ? (templatesRes as any).data : [],
      knowledgeDocs: Array.isArray((docsRes as any)?.data) ? (docsRes as any).data : [],
      traces: Array.isArray((tracesRes as any)?.data) ? (tracesRes as any).data : [],
    };
  });

export const runAiAgentSandboxSimulationFn = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        storeId: z.string().uuid().optional(),
        inputText: z.string().trim().min(2).max(1500),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = resolveAuthorizedStoreId(identity, data.storeId);
    const db = getServerClient();

    const [brief, storeMetaRes, productsRes] = await Promise.all([
      buildOperationalStoreAiBrief({
        db,
        storeId,
        queryText: data.inputText,
        includeRag: true,
        maxRagChunks: 4,
      }),
      Promise.resolve(
        db
          .from("stores")
          .select("id, name, slug, address, city, state, phone, logo_url, banner_url, payment_instructions, settings")
          .eq("id", storeId)
          .maybeSingle(),
      ).catch(() => ({ data: null })),
      Promise.resolve(
        db
          .from("products")
          .select("id, title, price_cents, slug, category, description, images")
          .eq("store_id", storeId)
          .in("status", ["published", "active"])
          .limit(6),
      ).catch(() => ({ data: [] })),
    ]);

    const storeMeta = (storeMetaRes as any)?.data || null;
    const simProducts = Array.isArray((productsRes as any)?.data) ? (productsRes as any).data : [];
    const structuredPayload = buildVisualBlocksForSdrContext({
      userQuestion: data.inputText,
      store: storeMeta
        ? {
            id: storeMeta.id,
            name: storeMeta.name,
            slug: storeMeta.slug,
            address: storeMeta.address,
            city: storeMeta.city,
            state: storeMeta.state,
            lat: typeof (storeMeta.settings as any)?.latitude === "number" ? (storeMeta.settings as any).latitude : null,
            lng: typeof (storeMeta.settings as any)?.longitude === "number" ? (storeMeta.settings as any).longitude : null,
            phone: storeMeta.phone,
            whatsapp: (storeMeta.settings as any)?.whatsapp || storeMeta.phone || null,
            logoUrl: storeMeta.logo_url,
            coverUrl: storeMeta.banner_url || null,
            paymentInstructions: storeMeta.payment_instructions,
          }
        : { id: storeId, name: brief.storeName },
      complementaryProducts: simProducts,
      policies: brief.policiesText ? brief.policiesText.split("\n").filter(Boolean) : undefined,
      workingHoursSummary: brief.workingHoursText || undefined,
    });

    const aiRes = await executeUnifiedAiCall({
      storeId,
      ownerId: identity.id || undefined,
      feature: "ai_agent_sandbox_simulation",
      taskType: "fast_json",
      responseFormat: "json_object",
      temperature: 0.3,
      maxTokens: 500,
      systemPrompt: `Você está executando uma simulação sandbox do agente de atendimento da empresa "${brief.storeName}".
Responda estritamente usando os fatos abaixo (sem inventar preços, horários ou políticas ausentes) e respeitando o Brand Voice e palavras proibidas.
${brief.formattedPromptBlock}

Retorne APENAS JSON válido:
{
  "replyText": "resposta pronta ao cliente em português natural",
  "fsmState": "discovery" | "rag_answering" | "proposal_or_cart" | "closing_or_booking" | "human_handoff",
  "intent": "string curta",
  "confidence": 0.0 a 1.0,
  "handoffTriggered": false
}`,
      userPrompt: `Mensagem simulada do cliente: ${data.inputText}`,
    });

    const parsed = (aiRes?.parsedJson || {}) as Record<string, any>;
    let fallbackParsed: Record<string, any> = parsed;
    if (!fallbackParsed.replyText && aiRes?.content) {
      try {
        const clean = aiRes.content.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
        fallbackParsed = JSON.parse(clean);
      } catch {
        fallbackParsed = { replyText: aiRes.content };
      }
    }

    return {
      replyText: String(fallbackParsed.replyText || "Não foi possível gerar resposta simulada."),
      fsmState: String(
        fallbackParsed.fsmState || (brief.ragHits.length > 0 ? "rag_answering" : "discovery"),
      ),
      intent: String(fallbackParsed.intent || "general_inquiry"),
      confidence:
        typeof fallbackParsed.confidence === "number"
          ? Math.max(0, Math.min(1, fallbackParsed.confidence))
          : brief.ragHits.length > 0
            ? 0.9
            : 0.78,
      handoffTriggered: Boolean(fallbackParsed.handoffTriggered),
      matchedDocs: brief.ragHits.map((h) => h.document_title),
      structuredPayload,
    };
  });
