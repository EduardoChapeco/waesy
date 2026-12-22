import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess, STAFF_ROLES } from "@/lib/server-access";
import { generateRealEmbedding, generateBatchEmbeddings } from "./ai-embedding-client";

export interface CopilotFolderDTO {
  id: string;
  user_id: string;
  store_id: string | null;
  name: string;
  icon: string;
  color: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface CopilotProjectDTO {
  id: string;
  folder_id: string | null;
  user_id: string;
  store_id: string | null;
  title: string;
  description: string | null;
  system_instructions: string | null;
  settings: Record<string, any>;
  file_count?: number;
  created_at: string;
  updated_at: string;
}

export interface CopilotProjectFileDTO {
  id: string;
  project_id: string;
  filename: string;
  file_url: string | null;
  file_type: string;
  file_size: number;
  status: "pending" | "indexing" | "ready" | "failed";
  excerpt?: string;
  created_at: string;
  updated_at: string;
}

const MAX_EXTRACTED_TEXT_CHARS = 180_000;
const STOP_WORDS = new Set([
  "para",
  "como",
  "qual",
  "quais",
  "onde",
  "sobre",
  "isso",
  "essa",
  "esse",
  "mais",
  "menos",
  "muito",
  "tudo",
  "aqui",
  "com",
  "sem",
  "por",
  "dos",
  "das",
  "nos",
  "nas",
  "uma",
  "uns",
  "umas",
  "que",
  "the",
  "and",
  "for",
  "with",
]);

function normalizeSearchTokens(text: string): string[] {
  return Array.from(
    new Set(
      String(text || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .split(/[^a-z0-9]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 3 && !STOP_WORDS.has(t)),
    ),
  );
}

/** Divide texto de conhecimento do projeto em blocos sobrepostos para indexação RAG. */
export function chunkProjectDocumentText(
  rawText: string,
  chunkSize = 1100,
  overlap = 180,
): string[] {
  const clean = String(rawText || "").replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  if (clean.length <= chunkSize) return [clean];

  const safeStep = Math.max(200, chunkSize - Math.min(overlap, Math.floor(chunkSize / 2)));
  const chunks: string[] = [];
  let offset = 0;

  while (offset < clean.length && chunks.length < 160) {
    const end = Math.min(clean.length, offset + chunkSize);
    const slice = clean.slice(offset, end).trim();
    if (slice) chunks.push(slice);
    if (end >= clean.length) break;
    offset += safeStep;
  }

  return chunks;
}

/** Ranqueia blocos de arquivos de conhecimento por aderência lexical ao prompt atual. */
export function scoreProjectChunks<
  T extends { content_chunk: string; chunk_index?: number; filename?: string; file_id?: string },
>(query: string, chunks: T[], limit = 5): Array<T & { score: number }> {
  if (!Array.isArray(chunks) || chunks.length === 0) return [];
  const queryTokens = normalizeSearchTokens(query);

  const scored = chunks.map((chunk, idx) => {
    if (queryTokens.length === 0) {
      return { ...chunk, score: 1 / (idx + 1) };
    }
    const normalizedChunk = String(chunk.content_chunk || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    let matches = 0;
    for (const token of queryTokens) {
      if (normalizedChunk.includes(token)) matches += 1;
    }
    const bonusEarly = 0.01 / ((chunk.chunk_index ?? idx) + 1);
    return {
      ...chunk,
      score: matches > 0 ? matches / queryTokens.length + bonusEarly : bonusEarly,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(1, limit));
}

/** Formata instruções do projeto + trechos recuperados em bloco estruturado <PROJECT_KNOWLEDGE_BASE>. */
export function formatProjectKnowledgePromptBlock(params: {
  projectTitle: string;
  systemInstructions?: string | null;
  snippets: Array<{ filename: string; content: string }>;
}): string {
  const cleanTitle = String(params.projectTitle || "Projeto").trim();
  const cleanInstructions = String(params.systemInstructions || "").trim();
  const validSnippets = (params.snippets || []).filter((s) => s.content?.trim());

  if (!cleanInstructions && validSnippets.length === 0) {
    return "";
  }

  const snippetBlock = validSnippets
    .map(
      (s, i) =>
        `[Arquivo ${i + 1}: ${s.filename}]\n${s.content.trim().slice(0, 1800)}`,
    )
    .join("\n\n");

  return [
    "<PROJECT_KNOWLEDGE_BASE>",
    `Projeto Ativo: ${cleanTitle}`,
    cleanInstructions ? `Diretrizes Permanentes do Projeto:\n${cleanInstructions}` : "",
    snippetBlock ? `Trechos da Base de Conhecimento do Projeto:\n${snippetBlock}` : "",
    "</PROJECT_KNOWLEDGE_BASE>",
  ]
    .filter(Boolean)
    .join("\n\n");
}

function stripDisallowedControlChars(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    const isAllowedWhitespace = code === 9 || code === 10 || code === 13;
    const isControl = code < 32 || code === 127;
    out += isControl && !isAllowedWhitespace ? " " : input[i];
  }
  return out;
}

function sanitizeExtractedText(raw: string): string {
  return stripDisallowedControlChars(String(raw || ""))
    .replace(/\s+\n/g, "\n")
    .trim()
    .slice(0, MAX_EXTRACTED_TEXT_CHARS);
}

async function assertCanAccessHierarchyRecord<
  T extends { id: string; user_id?: string | null; store_id?: string | null },
>(
  record: T | null,
  errorMsg: string,
  notFoundMsg: string,
  identity: Awaited<ReturnType<typeof getServerIdentity>>,
): Promise<T> {
  if (!record) {
    throw new Error(notFoundMsg);
  }

  const isMaster = ["platform_admin", "master"].includes(identity.role);
  const isOwner = record.user_id === identity.id;
  if (!isOwner && !isMaster) {
    if (record.store_id) {
      assertStoreAccess(identity, STAFF_ROLES, record.store_id);
    } else {
      throw new Error(errorMsg);
    }
  }

  return record;
}

async function assertCanAccessProject(
  db: ReturnType<typeof getServerClient>,
  projectId: string,
  identity: Awaited<ReturnType<typeof getServerIdentity>>,
) {
  const { data: project, error } = await db
    .from("copilot_projects")
    .select("*")
    .eq("id", projectId)
    .maybeSingle();

  if (error) {
    throw new Error("Projeto Copilot não encontrado.");
  }

  return assertCanAccessHierarchyRecord(
    project,
    "Sem permissão para acessar este projeto.",
    "Projeto Copilot não encontrado.",
    identity,
  );
}

async function assertCanAccessFolder(
  db: ReturnType<typeof getServerClient>,
  folderId: string,
  identity: Awaited<ReturnType<typeof getServerIdentity>>,
) {
  const { data: folder, error } = await db
    .from("copilot_folders")
    .select("*")
    .eq("id", folderId)
    .maybeSingle();

  if (error) {
    throw new Error("Pasta não encontrada.");
  }

  return assertCanAccessHierarchyRecord(
    folder,
    "Sem permissão para acessar esta pasta.",
    "Pasta não encontrada.",
    identity,
  );
}

/**
 * Recupera contexto e trechos relevantes da Base de Conhecimento de um projeto para injeção no Copilot.
 * Mantém subrequests sob orçamento estrito (no máximo 2 consultas Supabase).
 */
export async function retrieveRelevantProjectKnowledgeContext(
  params: {
    projectId: string;
    query: string;
    userId?: string;
    maxSnippets?: number;
  },
  customDb?: ReturnType<typeof getServerClient>,
): Promise<{
  projectTitle: string;
  systemInstructions: string | null;
  formattedContext: string;
  matchedFilesCount: number;
  snippets: Array<{ filename: string; content: string; score: number }>;
}> {
  if (!params.projectId) {
    return {
      projectTitle: "",
      systemInstructions: null,
      formattedContext: "",
      matchedFilesCount: 0,
      snippets: [],
    };
  }

  const db = customDb || getServerClient();
  const maxSnippets = Math.min(8, Math.max(1, params.maxSnippets || 5));

  const [{ data: project }, { data: files }] = await Promise.all([
    db
      .from("copilot_projects")
      .select("id, title, system_instructions, store_id, user_id")
      .eq("id", params.projectId)
      .maybeSingle(),
    db
      .from("copilot_project_files")
      .select("id, filename, extracted_text, status")
      .eq("project_id", params.projectId)
      .eq("status", "ready")
      .order("created_at", { ascending: false })
      .limit(12),
  ]);

  if (!project) {
    return {
      projectTitle: "",
      systemInstructions: null,
      formattedContext: "",
      matchedFilesCount: 0,
      snippets: [],
    };
  }

  const allChunks: Array<{ filename: string; content_chunk: string; chunk_index: number }> = [];
  for (const f of files || []) {
    const fileText = String((f as any).extracted_text || "").trim();
    if (!fileText) continue;
    const parts = chunkProjectDocumentText(fileText, 1100, 160);
    parts.forEach((part, idx) => {
      allChunks.push({
        filename: String((f as any).filename || "documento.txt"),
        content_chunk: part,
        chunk_index: idx,
      });
    });
  }

  const rankedLexical = scoreProjectChunks(params.query, allChunks, maxSnippets).map((item) => ({
    filename: item.filename,
    content: item.content_chunk,
    score: item.score,
  }));

  // Busca vetorial real em copilot_project_embeddings via Gemini Embedding + PGVector RPC
  const mergedByKey = new Map<string, { filename: string; content: string; score: number }>();
  try {
    const queryEmbedRes = await generateRealEmbedding(params.query.slice(0, 3500), {
      userId: params.userId,
      storeId: project.store_id || undefined,
      taskType: "RETRIEVAL_QUERY",
    });
    const qVec = queryEmbedRes?.embedding || null;
    if (Array.isArray(qVec) && qVec.length === 1536) {
      const { data: rpcMatches } = await db.rpc("match_copilot_project_embeddings", {
        p_project_id: params.projectId,
        query_embedding: JSON.stringify(qVec) as any,
        match_threshold: 0.25,
        match_count: maxSnippets,
      });
      if (Array.isArray(rpcMatches)) {
        const fileNameById = new Map<string, string>(
          (files || []).map((f: any) => [String(f.id), String(f.filename || "documento.txt")]),
        );
        for (const m of rpcMatches as any[]) {
          const content = String(m.content_chunk || "").trim();
          if (!content) continue;
          const filename = fileNameById.get(String(m.file_id)) || "conhecimento.txt";
          mergedByKey.set(content.slice(0, 120), {
            filename,
            content,
            score: Number(m.similarity || 0.7),
          });
        }
      }
    }
  } catch {
    /* preserva ranking lexical se offline/sem chave de embedding */
  }

  for (const lex of rankedLexical) {
    const key = lex.content.slice(0, 120);
    const existing = mergedByKey.get(key);
    if (!existing || lex.score > existing.score) {
      mergedByKey.set(key, lex);
    }
  }

  const ranked = Array.from(mergedByKey.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, maxSnippets);

  const formattedContext = formatProjectKnowledgePromptBlock({
    projectTitle: project.title,
    systemInstructions: project.system_instructions,
    snippets: ranked.map((r) => ({ filename: r.filename, content: r.content })),
  });

  return {
    projectTitle: project.title,
    systemInstructions: project.system_instructions || null,
    formattedContext,
    matchedFilesCount: (files || []).length,
    snippets: ranked,
  };
}

// ============================================================
// Server Functions: Pastas, Projetos e Base de Conhecimento
// ============================================================

export const listCopilotHierarchy = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid().optional() }).optional())
  .handler(async ({ data }): Promise<{ folders: CopilotFolderDTO[]; projects: CopilotProjectDTO[] }> => {
    const identity = await getServerIdentity().catch(() => null);
    if (!identity?.id) return { folders: [], projects: [] };

    const db = getServerClient();
    const targetStoreId = data?.storeId || identity.store_id || null;
    if (targetStoreId && targetStoreId !== identity.store_id) {
      assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
    }

    let foldersQuery = db
      .from("copilot_folders")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    let projectsQuery = db
      .from("copilot_projects")
      .select("*")
      .order("updated_at", { ascending: false });

    if (targetStoreId) {
      foldersQuery = foldersQuery.or(`store_id.eq.${targetStoreId},and(store_id.is.null,user_id.eq.${identity.id})`);
      projectsQuery = projectsQuery.or(`store_id.eq.${targetStoreId},and(store_id.is.null,user_id.eq.${identity.id})`);
    } else {
      foldersQuery = foldersQuery.is("store_id", null).eq("user_id", identity.id);
      projectsQuery = projectsQuery.is("store_id", null).eq("user_id", identity.id);
    }

    const [{ data: folders, error: folderErr }, { data: projects, error: projErr }] = await Promise.all([
      foldersQuery,
      projectsQuery,
    ]);

    if (folderErr || projErr) {
      return { folders: [], projects: [] };
    }

    const projectIds = (projects || []).map((p: any) => p.id).filter(Boolean);
    const fileCountMap = new Map<string, number>();
    if (projectIds.length > 0) {
      const { data: fileRows } = await db
        .from("copilot_project_files")
        .select("project_id")
        .in("project_id", projectIds);
      for (const row of fileRows || []) {
        const pid = String((row as any).project_id || "");
        if (pid) fileCountMap.set(pid, (fileCountMap.get(pid) || 0) + 1);
      }
    }

    return {
      folders: (folders || []) as CopilotFolderDTO[],
      projects: (projects || []).map((p: any) => ({
        ...p,
        file_count: fileCountMap.get(p.id) || 0,
      })) as CopilotProjectDTO[],
    };
  });

export const createCopilotFolder = createServerFn({ method: "POST" })
  .validator(
    z.object({
      name: z.string().trim().min(2).max(80),
      icon: z.string().trim().max(30).default("folder"),
      color: z.string().trim().max(30).optional(),
      storeId: z.string().uuid().optional(),
    }),
  )
  .handler(async ({ data }): Promise<CopilotFolderDTO> => {
    const identity = await getServerIdentity();
    const db = getServerClient();
    const resolvedStoreId = data.storeId || identity.store_id || null;
    if (resolvedStoreId) {
      assertStoreAccess(identity, STAFF_ROLES, resolvedStoreId);
    }

    const { data: created, error } = await db
      .from("copilot_folders")
      .insert({
        user_id: identity.id,
        store_id: resolvedStoreId,
        name: data.name,
        icon: data.icon,
        color: data.color || null,
      })
      .select()
      .single();

    if (error || !created) {
      throw new Error(`Falha ao criar pasta: ${error?.message || "erro inesperado"}`);
    }
    return created as CopilotFolderDTO;
  });

export const updateCopilotFolder = createServerFn({ method: "POST" })
  .validator(
    z.object({
      folderId: z.string().uuid(),
      name: z.string().trim().min(2).max(80).optional(),
      icon: z.string().trim().max(30).optional(),
      color: z.string().trim().max(30).nullish(),
    }),
  )
  .handler(async ({ data }): Promise<CopilotFolderDTO> => {
    const identity = await getServerIdentity();
    const db = getServerClient();
    await assertCanAccessFolder(db, data.folderId, identity);

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (data.name !== undefined) patch.name = data.name;
    if (data.icon !== undefined) patch.icon = data.icon;
    if (data.color !== undefined) patch.color = data.color;

    const { data: updated, error } = await db
      .from("copilot_folders")
      .update(patch)
      .eq("id", data.folderId)
      .select()
      .single();

    if (error || !updated) {
      throw new Error(`Falha ao atualizar pasta: ${error?.message || "erro inesperado"}`);
    }
    return updated as CopilotFolderDTO;
  });

export const deleteCopilotFolder = createServerFn({ method: "POST" })
  .validator(z.object({ folderId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const db = getServerClient();
    await assertCanAccessFolder(db, data.folderId, identity);

    // Desvincula projetos e conversas explicitamente antes de remover a pasta
    await db
      .from("copilot_projects")
      .update({ folder_id: null, updated_at: new Date().toISOString() })
      .eq("folder_id", data.folderId);
    await db
      .from("ai_threads")
      .update({ folder_id: null, updated_at: new Date().toISOString() })
      .eq("folder_id", data.folderId);
    try {
      await db
        .from("chat_threads")
        .update({ folder_id: null, updated_at: new Date().toISOString() })
        .eq("folder_id", data.folderId);
    } catch {
      /* tabela legada pode não possuir coluna folder_id */
    }

    const { error } = await db.from("copilot_folders").delete().eq("id", data.folderId);
    if (error) throw new Error(`Falha ao remover pasta: ${error.message}`);
    return { deleted: true, folderId: data.folderId };
  });

export const createCopilotProject = createServerFn({ method: "POST" })
  .validator(
    z.object({
      title: z.string().trim().min(2).max(120),
      description: z.string().trim().max(600).optional(),
      systemInstructions: z.string().trim().max(8000).optional(),
      folderId: z.string().uuid().nullish(),
      storeId: z.string().uuid().optional(),
    }),
  )
  .handler(async ({ data }): Promise<CopilotProjectDTO> => {
    const identity = await getServerIdentity();
    const db = getServerClient();
    const resolvedStoreId = data.storeId || identity.store_id || null;
    if (resolvedStoreId) {
      assertStoreAccess(identity, STAFF_ROLES, resolvedStoreId);
    }

    const { data: created, error } = await db
      .from("copilot_projects")
      .insert({
        folder_id: data.folderId || null,
        user_id: identity.id,
        store_id: resolvedStoreId,
        title: data.title,
        description: data.description || null,
        system_instructions: data.systemInstructions || null,
      })
      .select()
      .single();

    if (error || !created) {
      throw new Error(`Falha ao criar projeto: ${error?.message || "erro inesperado"}`);
    }
    return { ...(created as CopilotProjectDTO), file_count: 0 };
  });

export const updateCopilotProject = createServerFn({ method: "POST" })
  .validator(
    z.object({
      projectId: z.string().uuid(),
      title: z.string().trim().min(2).max(120).optional(),
      description: z.string().trim().max(600).nullish(),
      systemInstructions: z.string().trim().max(8000).nullish(),
      folderId: z.string().uuid().nullish(),
    }),
  )
  .handler(async ({ data }): Promise<CopilotProjectDTO> => {
    const identity = await getServerIdentity();
    const db = getServerClient();
    await assertCanAccessProject(db, data.projectId, identity);

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (data.title !== undefined) patch.title = data.title;
    if (data.description !== undefined) patch.description = data.description;
    if (data.systemInstructions !== undefined) patch.system_instructions = data.systemInstructions;
    if (data.folderId !== undefined) patch.folder_id = data.folderId;

    const { data: updated, error } = await db
      .from("copilot_projects")
      .update(patch)
      .eq("id", data.projectId)
      .select()
      .single();

    if (error || !updated) {
      throw new Error(`Falha ao atualizar projeto: ${error?.message || "erro inesperado"}`);
    }
    return updated as CopilotProjectDTO;
  });

export const deleteCopilotProject = createServerFn({ method: "POST" })
  .validator(z.object({ projectId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const db = getServerClient();
    await assertCanAccessProject(db, data.projectId, identity);

    // Desvincula conversas e remove artefatos RAG vinculados antes da exclusão do projeto
    await db
      .from("ai_threads")
      .update({ project_id: null, updated_at: new Date().toISOString() })
      .eq("project_id", data.projectId);
    try {
      await db
        .from("chat_threads")
        .update({ project_id: null, updated_at: new Date().toISOString() })
        .eq("project_id", data.projectId);
    } catch {
      /* tabela legada pode não possuir coluna project_id */
    }
    await db.from("copilot_project_embeddings").delete().eq("project_id", data.projectId);
    await db.from("copilot_project_files").delete().eq("project_id", data.projectId);

    const { error } = await db.from("copilot_projects").delete().eq("id", data.projectId);
    if (error) throw new Error(`Falha ao excluir projeto: ${error.message}`);
    return { deleted: true, projectId: data.projectId };
  });

export const assignThreadHierarchy = createServerFn({ method: "POST" })
  .validator(
    z.object({
      threadId: z.string().uuid(),
      folderId: z.string().uuid().nullish(),
      projectId: z.string().uuid().nullish(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const db = getServerClient();

    let resolvedFolderId = data.folderId ?? null;
    if (data.projectId) {
      const targetProj = await assertCanAccessProject(db, data.projectId, identity);
      if (resolvedFolderId === null && targetProj.folder_id) {
        resolvedFolderId = targetProj.folder_id;
      }
    }
    if (resolvedFolderId) {
      await assertCanAccessFolder(db, resolvedFolderId, identity);
    }

    const isMaster = ["platform_admin", "master"].includes(identity.role);
    const nowIso = new Date().toISOString();

    const { data: aiThread } = await db
      .from("ai_threads")
      .select("id, user_id, workspace_id, metadata")
      .eq("id", data.threadId)
      .maybeSingle();

    if (aiThread) {
      if (aiThread.user_id !== identity.id && !isMaster) {
        if (aiThread.workspace_id) {
          assertStoreAccess(identity, STAFF_ROLES, aiThread.workspace_id);
        } else {
          throw new Error("Sem permissão para mover esta conversa.");
        }
      }

      const mergedMetadata = {
        ...((aiThread.metadata as Record<string, unknown>) || {}),
        folder_id: resolvedFolderId,
        project_id: data.projectId ?? null,
      };

      const { data: aiUpdated, error: aiErr } = await db
        .from("ai_threads")
        .update({
          folder_id: resolvedFolderId,
          project_id: data.projectId ?? null,
          metadata: mergedMetadata,
          updated_at: nowIso,
        })
        .eq("id", data.threadId)
        .select("id, folder_id, project_id")
        .maybeSingle();

      if (!aiErr && aiUpdated) return aiUpdated;

      if (aiErr && /folder_id|project_id|42703/i.test(aiErr.message || "")) {
        const { error: metaErr } = await db
          .from("ai_threads")
          .update({ metadata: mergedMetadata, updated_at: nowIso })
          .eq("id", data.threadId);
        if (!metaErr) {
          return {
            id: data.threadId,
            folder_id: resolvedFolderId,
            project_id: data.projectId ?? null,
          };
        }
      }

      throw new Error(aiErr?.message || "Falha ao mover conversa.");
    }

    const { data: legacyThread } = await db
      .from("chat_threads")
      .select("id, customer_id, recipient_profile_id, store_id, assigned_to_profile_id, metadata")
      .eq("id", data.threadId)
      .maybeSingle();

    if (!legacyThread) {
      throw new Error("Conversa não encontrada para mover.");
    }

    const isLegacyOwner =
      legacyThread.customer_id === identity.id ||
      legacyThread.recipient_profile_id === identity.id ||
      legacyThread.assigned_to_profile_id === identity.id;
    if (!isLegacyOwner && !isMaster) {
      if (legacyThread.store_id) {
        assertStoreAccess(identity, STAFF_ROLES, legacyThread.store_id);
      } else {
        throw new Error("Sem permissão para mover esta conversa.");
      }
    }

    const legacyMetadata = {
      ...((legacyThread.metadata as Record<string, unknown>) || {}),
      folder_id: resolvedFolderId,
      project_id: data.projectId ?? null,
    };

    const { data: legacyUpdated, error } = await db
      .from("chat_threads")
      .update({
        folder_id: resolvedFolderId,
        project_id: data.projectId ?? null,
        metadata: legacyMetadata,
        updated_at: nowIso,
      })
      .eq("id", data.threadId)
      .select("id, folder_id, project_id")
      .maybeSingle();

    if (error || !legacyUpdated) {
      throw new Error(error?.message || "Conversa não encontrada para mover.");
    }
    return legacyUpdated;
  });

export const listCopilotProjectFiles = createServerFn({ method: "GET" })
  .validator(z.object({ projectId: z.string().uuid() }))
  .handler(async ({ data }): Promise<CopilotProjectFileDTO[]> => {
    const identity = await getServerIdentity();
    const db = getServerClient();
    await assertCanAccessProject(db, data.projectId, identity);

    const { data: rows, error } = await db
      .from("copilot_project_files")
      .select("id, project_id, filename, file_url, file_type, file_size, status, extracted_text, created_at, updated_at")
      .eq("project_id", data.projectId)
      .order("created_at", { ascending: false });

    if (error || !rows) return [];
    return rows.map((row: any) => ({
      id: row.id,
      project_id: row.project_id,
      filename: row.filename,
      file_url: row.file_url,
      file_type: row.file_type,
      file_size: Number(row.file_size || 0),
      status: row.status || "ready",
      excerpt: String(row.extracted_text || "").slice(0, 180),
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));
  });

export const uploadCopilotProjectContextFile = createServerFn({ method: "POST" })
  .validator(
    z
      .object({
        projectId: z.string().uuid(),
        filename: z.string().trim().min(1).max(160),
        fileType: z.string().trim().max(120).default("text/plain"),
        fileSize: z.number().int().min(0).max(15 * 1024 * 1024).default(0),
        contentText: z.string().optional().default(""),
        fileBase64: z.string().max(22_000_000).optional(),
        fileUrl: z.string().url().optional(),
      })
      .refine((v) => Boolean(v.contentText?.trim() || v.fileBase64?.trim()), {
        message: "Informe o conteúdo de texto ou arquivo extraível.",
      }),
  )
  .handler(async ({ data }): Promise<CopilotProjectFileDTO & { chunksCount: number }> => {
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Não autorizado");
    const db = getServerClient();
    const project = await assertCanAccessProject(db, data.projectId, identity);

    let resolvedRawText = data.contentText?.trim() || "";
    if (!resolvedRawText && data.fileBase64) {
      const cleanB64 = data.fileBase64.includes(",") ? data.fileBase64.split(",", 2)[1].trim() : data.fileBase64.trim();
      const lowerName = data.filename.toLowerCase();
      const lowerMime = (data.fileType || "").toLowerCase();

      if (lowerMime.includes("wordprocessingml") || lowerName.endsWith(".docx")) {
        const { extractZipEntryBytes, convertWordDocumentXmlToMarkdown } = await import(
          "@/lib/contracts/document-file-parser"
        );
        const rawBytes = Uint8Array.from(Buffer.from(cleanB64, "base64"));
        const xmlBytes = await extractZipEntryBytes(rawBytes, "word/document.xml");
        if (xmlBytes) {
          resolvedRawText = convertWordDocumentXmlToMarkdown(new TextDecoder("utf-8").decode(xmlBytes)).markdown;
        }
      } else {
        const { inferMimeTypeFromFileName } = await import("@/lib/ai/multimodal-payload");
        const { prepareHybridDocument } = await import("./hybrid-document-ocr.server");
        const effectiveMime = inferMimeTypeFromFileName(data.filename, data.fileType || "application/pdf");
        const prepared = await prepareHybridDocument(
          {
            base64: cleanB64,
            mimeType: effectiveMime,
            fileName: data.filename,
          },
          { minCharsSinglePage: 40 },
        );
        if (prepared.hasReliableMechanicalText) {
          resolvedRawText = prepared.mechanicalText;
        } else {
          const { executeUnifiedAiCall } = await import("./api-orchestrator.functions");
          const runProjectVision = async (payloads: Array<{ mimeType: string; base64: string }>) =>
            executeUnifiedAiCall({
              taskType: "ocr",
              feature: "copilot_project_knowledge_ocr",
              storeId: project.store_id || undefined,
              ownerId: identity.id || undefined,
              preferredProvider: "gemini",
              systemPrompt:
                "Extraia integralmente o texto, tabelas, valores, cláusulas e regras do documento em Markdown limpo, sem inventar dados.",
              userPrompt: `Extraia todo o conteúdo textual e estruturado do arquivo "${data.filename}" para indexação em base de conhecimento.`,
              images: payloads,
              temperature: 0.1,
              maxTokens: 6144,
            });
          try {
            const aiRes = await runProjectVision(prepared.primaryVisionPayloads);
            resolvedRawText = aiRes.text || aiRes.content || "";
          } catch (primaryErr) {
            if (prepared.fallbackImagePages.length > 0) {
              const fallbackRes = await runProjectVision(prepared.fallbackImagePages.slice(0, 8));
              resolvedRawText = fallbackRes.text || fallbackRes.content || "";
            } else {
              throw primaryErr;
            }
          }
        }
      }
    }

    const sanitizedText = sanitizeExtractedText(resolvedRawText);
    if (!sanitizedText) {
      throw new Error("Não foi possível extrair conteúdo textual utilizável deste arquivo.");
    }

    const { data: insertedFile, error: fileErr } = await db
      .from("copilot_project_files")
      .insert({
        project_id: data.projectId,
        user_id: identity.id,
        store_id: project.store_id || null,
        filename: data.filename,
        file_url: data.fileUrl || null,
        file_type: data.fileType,
        file_size: data.fileSize || Buffer.byteLength(sanitizedText, "utf8"),
        extracted_text: sanitizedText,
        status: "indexing",
      })
      .select()
      .single();

    if (fileErr || !insertedFile) {
      throw new Error(`Falha ao salvar arquivo no projeto: ${fileErr?.message || "erro"}`);
    }

    const chunks = chunkProjectDocumentText(sanitizedText);
    let batchVectors: Array<number[] | null> = new Array(chunks.length).fill(null);
    if (chunks.length > 0) {
      try {
        const batchRes = await generateBatchEmbeddings({
          texts: chunks,
          taskType: "RETRIEVAL_DOCUMENT",
          authContext: { userId: identity.id, storeId: project.store_id || undefined },
        });
        batchVectors = batchRes.embeddings;
      } catch {
        batchVectors = new Array(chunks.length).fill(null);
      }
    }

    const embeddingRows = chunks.map((chunkText, idx) => ({
      file_id: insertedFile.id,
      project_id: data.projectId,
      chunk_index: idx,
      content_chunk: chunkText,
      embedding:
        Array.isArray(batchVectors[idx]) && batchVectors[idx]!.length === 1536
          ? batchVectors[idx]
          : null,
    }));

    if (embeddingRows.length > 0) {
      const { error: chunkErr } = await db
        .from("copilot_project_embeddings")
        .insert(embeddingRows);

      if (chunkErr) {
        await db
          .from("copilot_project_files")
          .update({ status: "failed", updated_at: new Date().toISOString() })
          .eq("id", insertedFile.id);
        throw new Error(`Falha ao indexar blocos de conhecimento: ${chunkErr.message}`);
      }
    }

    await db
      .from("copilot_project_files")
      .update({ status: "ready", updated_at: new Date().toISOString() })
      .eq("id", insertedFile.id);

    await db
      .from("copilot_projects")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", data.projectId);

    return {
      id: insertedFile.id,
      project_id: insertedFile.project_id,
      filename: insertedFile.filename,
      file_url: insertedFile.file_url,
      file_type: insertedFile.file_type,
      file_size: Number(insertedFile.file_size || 0),
      status: "ready",
      excerpt: sanitizedText.slice(0, 180),
      created_at: insertedFile.created_at,
      updated_at: insertedFile.updated_at,
      chunksCount: embeddingRows.length,
    };
  });

export const deleteCopilotProjectContextFile = createServerFn({ method: "POST" })
  .validator(z.object({ fileId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const db = getServerClient();

    const { data: fileRow, error } = await db
      .from("copilot_project_files")
      .select("id, project_id")
      .eq("id", data.fileId)
      .maybeSingle();

    if (error || !fileRow) {
      throw new Error("Arquivo de contexto não encontrado.");
    }

    await assertCanAccessProject(db, fileRow.project_id, identity);
    const { error: delErr } = await db
      .from("copilot_project_files")
      .delete()
      .eq("id", data.fileId);

    if (delErr) {
      throw new Error(`Falha ao remover arquivo: ${delErr.message}`);
    }

    return { deleted: true, fileId: data.fileId };
  });
