/**
 * store-knowledge.server.ts — Motor Puro de Fragmentação, Busca Híbrida RAG
 * (`search_store_knowledge_hybrid`) e Compilação Unificada de Contexto para Agentes de IA.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { generateRealEmbedding } from "@/services/ai-embedding-client";
import { sanitizeForAI } from "@/lib/ai/prompt-sanitizer";

export interface StoreKnowledgeHit {
  chunk_id: string;
  document_id: string;
  document_title: string;
  source_type: string;
  chunk_index: number;
  content: string;
  vector_similarity: number;
  lexical_rank: number;
  rrf_score: number;
}

export interface OperationalStoreAiBrief {
  storeId: string;
  storeName: string;
  companyIdentity: string;
  workingHoursText: string;
  policiesText: string;
  brandVoiceText: string;
  knowledgeDirectives: string;
  ragHits: StoreKnowledgeHit[];
  forbiddenTerms: string[];
  formattedPromptBlock: string;
}

/**
 * Quebra texto longo em chunks determinísticos com sobreposição controlada.
 */
export function chunkKnowledgeText(
  rawText: string,
  maxChars = 900,
  overlap = 120,
): string[] {
  const normalized = String(rawText || "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const safeMax = Math.max(200, maxChars);
  const safeOverlap = Math.max(0, Math.min(Math.floor(safeMax / 3), overlap));
  const chunks: string[] = [];
  let cursor = 0;

  while (cursor < normalized.length) {
    let end = Math.min(normalized.length, cursor + safeMax);

    if (end < normalized.length) {
      const slice = normalized.slice(cursor, end);
      const lastParagraph = slice.lastIndexOf("\n\n");
      const lastNewline = slice.lastIndexOf("\n");
      const lastSentence = Math.max(
        slice.lastIndexOf(". "),
        slice.lastIndexOf("! "),
        slice.lastIndexOf("? "),
      );
      const lastSpace = slice.lastIndexOf(" ");

      const minCut = Math.floor(safeMax * 0.55);
      if (lastParagraph >= minCut) {
        end = cursor + lastParagraph;
      } else if (lastNewline >= minCut) {
        end = cursor + lastNewline;
      } else if (lastSentence >= minCut) {
        end = cursor + lastSentence + 1;
      } else if (lastSpace >= minCut) {
        end = cursor + lastSpace;
      }
    }

    const piece = normalized.slice(cursor, end).trim();
    if (piece.length > 0) {
      chunks.push(piece);
    }

    if (end >= normalized.length) break;
    const nextCursor = Math.max(cursor + 1, end - safeOverlap);
    cursor = nextCursor;
  }

  return chunks;
}

export async function computeContentHashHex(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(String(text || ""));
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Fallback determinístico em ambientes sem WebCrypto
  let hash = 2166136261;
  for (let i = 0; i < encoded.length; i++) {
    hash ^= encoded[i];
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a-${(hash >>> 0).toString(16)}`;
}

const WEEKDAY_LABELS_PT: Array<{ key: string; alt: string; label: string }> = [
  { key: "mon", alt: "monday", label: "Seg" },
  { key: "tue", alt: "tuesday", label: "Ter" },
  { key: "wed", alt: "wednesday", label: "Qua" },
  { key: "thu", alt: "thursday", label: "Qui" },
  { key: "fri", alt: "friday", label: "Sex" },
  { key: "sat", alt: "saturday", label: "Sáb" },
  { key: "sun", alt: "sunday", label: "Dom" },
];

export function formatWorkingHoursSummary(rawHours: unknown): string {
  if (!rawHours || typeof rawHours !== "object") return "";
  const record = rawHours as Record<string, any>;
  const parts: string[] = [];

  for (const day of WEEKDAY_LABELS_PT) {
    const val = record[day.key] ?? record[day.alt];
    if (!val) continue;
    if (typeof val === "string" && val.trim()) {
      parts.push(`${day.label}: ${val.trim()}`);
    } else if (typeof val === "object") {
      if (val.closed === true || val.isOpen === false || val.enabled === false) {
        parts.push(`${day.label}: Fechado`);
      } else {
        const open = val.open || val.start || "08:00";
        const close = val.close || val.end || "18:00";
        parts.push(`${day.label}: ${open}-${close}`);
      }
    }
  }

  return parts.join(" | ");
}

async function safeDbPromise<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

/**
 * Executa busca híbrida (pgvector + FTS RRF) via `search_store_knowledge_hybrid`
 * com fallback lexical estritamente isolado por `store_id`.
 */
export async function searchStoreKnowledgeHybridServer(
  db: SupabaseClient | any,
  params: {
    storeId: string;
    queryText: string;
    matchCount?: number;
    rrfK?: number;
  },
): Promise<StoreKnowledgeHit[]> {
  const cleanQuery = String(params.queryText || "").trim().slice(0, 600);
  if (!params.storeId || !cleanQuery) return [];

  const matchCount = Math.min(12, Math.max(1, params.matchCount ?? 5));
  const rrfK = Math.min(120, Math.max(1, params.rrfK ?? 60));

  let queryEmbeddingStr: string | null = null;
  try {
    const embRes = await generateRealEmbedding(cleanQuery, {
      storeId: params.storeId,
      taskType: "RETRIEVAL_QUERY",
    });
    if (embRes?.embedding && embRes.embedding.length === 1536) {
      queryEmbeddingStr = JSON.stringify(embRes.embedding);
    }
  } catch {
    queryEmbeddingStr = null;
  }

  // 1. Tenta RPC híbrido oficial (FTS + HNSW + RRF)
  try {
    if (typeof db?.rpc === "function") {
      const { data: rpcRows, error: rpcErr } = await db.rpc("search_store_knowledge_hybrid", {
        p_store_id: params.storeId,
        p_query: cleanQuery,
        p_query_embedding: queryEmbeddingStr as any,
        p_match_count: matchCount,
        p_rrf_k: rrfK,
      });

      if (!rpcErr && Array.isArray(rpcRows) && rpcRows.length > 0) {
        return rpcRows.map((r: any) => ({
          chunk_id: String(r.chunk_id),
          document_id: String(r.document_id),
          document_title: String(r.document_title || "Base de Conhecimento"),
          source_type: String(r.source_type || "manual"),
          chunk_index: Number(r.chunk_index || 0),
          content: String(r.content || ""),
          vector_similarity: Number(r.vector_similarity || 0),
          lexical_rank: Number(r.lexical_rank || 0),
          rrf_score: Number(r.rrf_score || 0),
        }));
      }
    }
  } catch {
    // Fallback lexical resiliente abaixo
  }

  // 2. Fallback lexical estritamente escopado por store_id
  const tokens = cleanQuery
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3);

  if (tokens.length === 0) return [];

  try {
    const [chunksRes, docsRes] = await Promise.all([
      db
        .from("store_knowledge_chunks")
        .select("id, store_id, document_id, chunk_index, content")
        .eq("store_id", params.storeId)
        .order("created_at", { ascending: false })
        .limit(80),
      db
        .from("store_knowledge_documents")
        .select("id, title, source_type, status")
        .eq("store_id", params.storeId)
        .eq("status", "ready")
        .limit(50),
    ]);

    const chunks = Array.isArray(chunksRes?.data) ? chunksRes.data : [];
    const docs = Array.isArray(docsRes?.data) ? docsRes.data : [];
    if (chunks.length === 0) return [];

    const docMap = new Map<string, { title: string; source_type: string }>();
    for (const d of docs) {
      if (d?.id) {
        docMap.set(String(d.id), {
          title: String(d.title || "Documento"),
          source_type: String(d.source_type || "manual"),
        });
      }
    }

    const scored = chunks
      .filter((c: any) => !c.store_id || c.store_id === params.storeId)
      .filter((c: any) => docs.length === 0 || docMap.has(String(c.document_id)))
      .map((c: any) => {
        const docMeta = docMap.get(String(c.document_id));
        const hay = `${docMeta?.title || ""} ${String(c.content || "")}`
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");
        let hits = 0;
        for (const tk of tokens) {
          if (hay.includes(tk)) hits += 1;
        }
        return { chunk: c, score: hits / tokens.length };
      })
      .filter((item: { score: number }) => item.score > 0)
      .sort((a: { score: number }, b: { score: number }) => b.score - a.score)
      .slice(0, matchCount);

    return scored.map(({ chunk, score }: { chunk: any; score: number }) => {
      const docMeta = docMap.get(String(chunk.document_id));
      return {
        chunk_id: String(chunk.id),
        document_id: String(chunk.document_id),
        document_title: docMeta?.title || "Base de Conhecimento",
        source_type: docMeta?.source_type || "manual",
        chunk_index: Number(chunk.chunk_index || 0),
        content: String(chunk.content || ""),
        vector_similarity: 0,
        lexical_rank: score,
        rrf_score: score,
      };
    });
  } catch {
    return [];
  }
}

/**
 * Compila um resumo operacional unificado e token-safe para qualquer agente de IA
 * (WhatsApp Autônomo, Omnichannel Copilot, Web SDR, Copilot Interno e Simulador).
 */
export async function buildOperationalStoreAiBrief(params: {
  db: SupabaseClient | any;
  storeId: string;
  queryText?: string;
  includeRag?: boolean;
  maxRagChunks?: number;
}): Promise<OperationalStoreAiBrief> {
  const { db, storeId, queryText = "", includeRag = true, maxRagChunks = 4 } = params;

  const [storeRow, brandDnaRow, voiceSettingsRow, briefingRow, ragHits] = await Promise.all([
    safeDbPromise<Record<string, any> | null>(async () => {
      const { data } = await db
        .from("stores")
        .select(
          "id, name, description, phone, email, address, city, state, ai_knowledge_base, payment_instructions, settings",
        )
        .eq("id", storeId)
        .maybeSingle();
      return (data as Record<string, any> | null) ?? null;
    }, null),
    safeDbPromise<Record<string, any> | null>(async () => {
      const { data } = await db
        .from("brand_dna_profiles")
        .select("archetype, tone_of_voice, tone_rules, do_words, forbidden_words, content_pillars")
        .eq("store_id", storeId)
        .maybeSingle();
      return (data as Record<string, any> | null) ?? null;
    }, null),
    safeDbPromise<Record<string, any> | null>(async () => {
      const { data } = await db
        .from("ai_brand_voice_settings")
        .select("persona_name, formality, verbosity, approved_examples, forbidden_terms")
        .eq("store_id", storeId)
        .maybeSingle();
      return (data as Record<string, any> | null) ?? null;
    }, null),
    safeDbPromise<Record<string, any> | null>(async () => {
      const { data } = await db
        .from("briefings")
        .select("title, business_model, ideal_customer_profile, competitors")
        .eq("store_id", storeId)
        .maybeSingle();
      return (data as Record<string, any> | null) ?? null;
    }, null),
    includeRag && queryText.trim().length > 0
      ? searchStoreKnowledgeHybridServer(db, {
          storeId,
          queryText,
          matchCount: maxRagChunks,
        }).catch(() => [])
      : Promise.resolve([] as StoreKnowledgeHit[]),
  ]);

  const settings =
    storeRow?.settings && typeof storeRow.settings === "object"
      ? (storeRow.settings as Record<string, any>)
      : {};
  const storeName = String(storeRow?.name || "Empresa").trim();

  const identityParts = [
    storeName ? `Empresa: ${storeName}` : null,
    storeRow?.description ? `Sobre: ${String(storeRow.description).slice(0, 350)}` : null,
    [storeRow?.address, storeRow?.city, storeRow?.state].filter(Boolean).length > 0
      ? `Localização: ${[storeRow?.address, storeRow?.city, storeRow?.state].filter(Boolean).join(", ")}`
      : null,
    storeRow?.phone ? `Telefone/WhatsApp: ${storeRow.phone}` : null,
  ].filter(Boolean) as string[];

  const workingHoursText = formatWorkingHoursSummary(
    settings.working_hours || settings.business_hours || settings.opening_hours,
  );

  const policiesObj = (settings.policies || {}) as Record<string, any>;
  const policyParts = [
    policiesObj.return_policy ? `Trocas/Devoluções: ${String(policiesObj.return_policy).slice(0, 450)}` : null,
    policiesObj.cancellation_policy
      ? `Cancelamento: ${String(policiesObj.cancellation_policy).slice(0, 450)}`
      : null,
    policiesObj.quotation_policy ? `Cotações: ${String(policiesObj.quotation_policy).slice(0, 400)}` : null,
    policiesObj.terms ? `Termos: ${String(policiesObj.terms).slice(0, 400)}` : null,
    storeRow?.payment_instructions
      ? `Pagamentos: ${String(storeRow.payment_instructions).slice(0, 450)}`
      : null,
  ].filter(Boolean) as string[];
  const policiesText = policyParts.join("\n");

  const forbiddenTerms = Array.from(
    new Set([
      ...(Array.isArray(brandDnaRow?.forbidden_words)
        ? brandDnaRow.forbidden_words.map(String)
        : []),
      ...(Array.isArray(voiceSettingsRow?.forbidden_terms)
        ? voiceSettingsRow.forbidden_terms.map(String)
        : []),
    ]),
  ).filter(Boolean);

  let icpObj: Record<string, any> = {};
  if (briefingRow?.ideal_customer_profile && typeof briefingRow.ideal_customer_profile === "object") {
    icpObj = briefingRow.ideal_customer_profile as Record<string, any>;
  } else if (typeof briefingRow?.ideal_customer_profile === "string") {
    try {
      const parsedIcp = JSON.parse(briefingRow.ideal_customer_profile);
      if (parsedIcp && typeof parsedIcp === "object") icpObj = parsedIcp as Record<string, any>;
    } catch {
      /* texto livre em ideal_customer_profile */
    }
  }
  const briefingContent = ((icpObj.content as Record<string, any> | undefined) || icpObj || {}) as Record<string, any>;
  const briefingCompany = ((icpObj.company as Record<string, any> | undefined) || {}) as Record<string, any>;
  const toneOfVoice = String(
    brandDnaRow?.tone_of_voice ||
      briefingContent.tone_of_voice ||
      icpObj.tone_of_voice ||
      "",
  ).trim();
  const briefingValueProp = String(
    briefingCompany.value_proposition ||
      briefingRow?.business_model ||
      icpObj.value_proposition ||
      "",
  ).trim();

  const voiceParts = [
    voiceSettingsRow?.persona_name ? `Persona: ${voiceSettingsRow.persona_name}` : null,
    brandDnaRow?.archetype ? `Arquétipo: ${brandDnaRow.archetype}` : null,
    toneOfVoice ? `Tom de Voz: ${toneOfVoice}` : null,
    voiceSettingsRow?.formality ? `Formalidade: ${voiceSettingsRow.formality}` : null,
    voiceSettingsRow?.verbosity ? `Densidade: ${voiceSettingsRow.verbosity}` : null,
    briefingValueProp
      ? `Proposta de Valor: ${briefingValueProp.slice(0, 260)}`
      : null,
    Array.isArray(brandDnaRow?.tone_rules) && brandDnaRow.tone_rules.length > 0
      ? `Regras de Comunicação: ${brandDnaRow.tone_rules.slice(0, 5).join("; ")}`
      : null,
    Array.isArray(brandDnaRow?.do_words) && brandDnaRow.do_words.length > 0
      ? `Vocabulário Recomendado: ${brandDnaRow.do_words.slice(0, 10).join(", ")}`
      : null,
    forbiddenTerms.length > 0
      ? `Termos/Abordagens Proibidas (NUNCA USAR): ${forbiddenTerms.slice(0, 15).join(", ")}`
      : null,
    Array.isArray(voiceSettingsRow?.approved_examples) && voiceSettingsRow.approved_examples.length > 0
      ? `Exemplos Aprovados: ${voiceSettingsRow.approved_examples.slice(0, 2).join(" | ")}`
      : null,
  ].filter(Boolean) as string[];

  const knowledgeDirectives =
    typeof storeRow?.ai_knowledge_base === "string" && storeRow.ai_knowledge_base.trim()
      ? sanitizeForAI(storeRow.ai_knowledge_base.trim(), 3000)
      : "";

  const sections: string[] = [];
  if (identityParts.length > 0) {
    sections.push(
      `=== IDENTIDADE DA EMPRESA ===\n${identityParts.join("\n")}${workingHoursText ? `\nHorários: ${workingHoursText}` : ""}`,
    );
  }
  if (voiceParts.length > 0) {
    sections.push(`=== BRAND VOICE & POSICIONAMENTO ===\n${voiceParts.join("\n")}`);
  }
  if (policiesText) {
    sections.push(`=== POLÍTICAS & CONDIÇÕES OFICIAIS ===\n${sanitizeForAI(policiesText, 1800)}`);
  }
  if (knowledgeDirectives) {
    sections.push(`=== DIRETRIZES DA BASE DE CONHECIMENTO ===\n${knowledgeDirectives}`);
  }
  if (ragHits.length > 0) {
    const ragLines = ragHits.map(
      (h) => `[${h.document_title} (${h.source_type})] ${sanitizeForAI(h.content, 650)}`,
    );
    sections.push(`=== TRECHOS RECUPERADOS DA BASE DE CONHECIMENTO (RAG) ===\n${ragLines.join("\n---\n")}`);
  }

  return {
    storeId,
    storeName,
    companyIdentity: identityParts.join(" | "),
    workingHoursText,
    policiesText,
    brandVoiceText: voiceParts.join("\n"),
    knowledgeDirectives,
    ragHits,
    forbiddenTerms,
    formattedPromptBlock: sections.join("\n\n"),
  };
}
