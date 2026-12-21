/**
 * mcp-tools-builder.server.ts — Ponte Cirúrgica MCP Copilot ↔ Omni-Builder AST
 * Permite listar, inspecionar, gerar drafts reais via LLM e aplicar patches cirúrgicos
 * em documentos do Omni-Builder sem reescrita destrutiva e com governança multi-tenant.
 */

import type { McpExecutionContext } from "@/registries/mcp-tool-registry";
import { createEmptyOmniPage, OmniPageDocumentSchema } from "@/types/omni-builder";
import { orchestrateAiBuilderSquadWithLlm } from "./ai-builder-squad";

function requireBuilderStore(ctx: McpExecutionContext, argsStoreId?: string): string {
  const storeId = argsStoreId || ctx.storeId;
  if (!storeId) {
    throw new Error("Contexto de loja (storeId) obrigatório para operar o Omni-Builder.");
  }
  return storeId;
}

export async function handleOmniBuilderListDocuments(
  ctx: McpExecutionContext,
  args: { storeId?: string; limit?: number },
) {
  const storeId = requireBuilderStore(ctx, args.storeId);
  const limit = Math.min(Math.max(Number(args.limit || 20), 1), 50);

  const { data: docs, error } = await ctx.supabase
    .from("experience_documents")
    .select("id, title, slug, document_type, is_active, updated_at, published_at")
    .eq("store_id", storeId)
    .order("updated_at", { ascending: false })
    .limit(limit);

  if (error) throw new Error(`Falha ao listar documentos do Builder: ${error.message}`);

  return {
    storeId,
    count: (docs || []).length,
    documents: docs || [],
    _summary: `${(docs || []).length} página(s) do Omni-Builder listadas.`,
  };
}

export async function handleOmniBuilderInspectDocument(
  ctx: McpExecutionContext,
  args: { storeId?: string; documentId: string },
) {
  const storeId = requireBuilderStore(ctx, args.storeId);
  const { data: doc, error } = await ctx.supabase
    .from("experience_documents")
    .select("id, title, slug, document_type, is_active, settings, updated_at")
    .eq("id", args.documentId)
    .eq("store_id", storeId)
    .maybeSingle();

  if (error || !doc) {
    throw new Error("Documento do Omni-Builder não encontrado para esta loja.");
  }

  const settings = ((doc.settings as any) || {}) as Record<string, any>;
  const draftPage = settings.omni_page_draft || settings.omni_page || null;
  const blocks = Array.isArray(draftPage?.blocks)
    ? draftPage.blocks.map((b: any, idx: number) => ({
        index: idx,
        id: b.id,
        type: b.type,
        title: b.title || b.config?.title || b.data?.title || b.type,
        isVisible: b.is_visible !== false && b.isHidden !== true,
      }))
    : [];

  return {
    documentId: doc.id,
    title: doc.title,
    slug: doc.slug,
    isActive: Boolean(doc.is_active),
    blocksCount: blocks.length,
    blocks,
    editorUrl: `/workspace/builder/${doc.id}/editor`,
    publicUrl: doc.is_active ? `/paginas/${doc.slug}` : null,
    _summary: `Documento "${doc.title}" possui ${blocks.length} bloco(s).`,
  };
}

export async function handleOmniBuilderGeneratePageDraft(
  ctx: McpExecutionContext,
  args: { storeId?: string; title: string; prompt: string; slug?: string },
) {
  const storeId = requireBuilderStore(ctx, args.storeId);
  const squad = await orchestrateAiBuilderSquadWithLlm({
    userPrompt: args.prompt,
    storeId,
    storeName: args.title,
  });

  if (!squad.success || !squad.blocks || squad.blocks.length === 0) {
    throw new Error(squad.error || "Não foi possível gerar os blocos da página.");
  }
  if (squad.source !== "llm") {
    throw new Error("Nenhum provedor de IA ativo respondeu para compor a página no Omni-Builder.");
  }

  const cleanSlug =
    (args.slug || args.title)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 56) || `pagina-${Date.now().toString(36)}`;

  const omniPage = createEmptyOmniPage(cleanSlug, args.title, "landing_page");
  omniPage.blocks = squad.blocks;
  const validatedPage = OmniPageDocumentSchema.parse(omniPage);

  const { data: created, error: insErr } = await ctx.supabase
    .from("experience_documents")
    .insert({
      store_id: storeId,
      title: args.title,
      slug: `${cleanSlug}-${Date.now().toString(36).slice(-4)}`,
      document_type: "landing_page",
      is_active: false,
      settings: {
        omni_page_draft: validatedPage,
        omni_page: validatedPage,
        ai_provenance: {
          generatedBy: "copilot_omnibuilder_mcp",
          actorId: ctx.identity?.id || null,
          source: "llm",
          reviewRequired: true,
          humanReviewed: false,
          generatedAt: new Date().toISOString(),
        },
      },
    })
    .select("id, slug, title")
    .single();

  if (insErr || !created?.id) {
    throw new Error(`Falha ao criar rascunho no Omni-Builder: ${insErr?.message || "erro"}`);
  }

  // Persiste snapshot versionado atômico quando RPC disponível
  await ctx.supabase
    .rpc("persist_omni_document_snapshot", {
      p_document_id: created.id,
      p_store_id: storeId,
      p_actor_id: ctx.identity?.id || null,
      p_snapshot: validatedPage,
      p_publish: false,
    })
    .then(() => null, () => null);

  return {
    documentId: created.id,
    title: created.title,
    slug: created.slug,
    blocksCount: validatedPage.blocks.length,
    source: "llm",
    reviewRequired: true,
    editorUrl: `/workspace/builder/${created.id}/editor`,
    _summary: `Rascunho "${created.title}" criado com ${validatedPage.blocks.length} blocos via LLM real (revisão humana obrigatória antes de publicar).`,
  };
}

export async function handleOmniBuilderPatchBlock(
  ctx: McpExecutionContext,
  args: {
    storeId?: string;
    documentId: string;
    blockId: string;
    patch: {
      title?: string;
      subtitle?: string;
      description?: string;
      cta_text?: string;
      cta_link?: string;
      is_visible?: boolean;
    };
  },
) {
  const storeId = requireBuilderStore(ctx, args.storeId);
  const { data: doc, error } = await ctx.supabase
    .from("experience_documents")
    .select("id, title, slug, settings")
    .eq("id", args.documentId)
    .eq("store_id", storeId)
    .maybeSingle();

  if (error || !doc) {
    throw new Error("Documento não encontrado para aplicar patch no Omni-Builder.");
  }

  const settings = ((doc.settings as any) || {}) as Record<string, any>;
  const draftPage = structuredClone(settings.omni_page_draft || settings.omni_page);
  if (!draftPage || !Array.isArray(draftPage.blocks)) {
    throw new Error("Documento não possui estrutura AST Omni válida para patch cirúrgico.");
  }

  const targetIdx = draftPage.blocks.findIndex((b: any) => b.id === args.blockId);
  if (targetIdx === -1) {
    throw new Error(`Bloco "${args.blockId}" não encontrado no documento.`);
  }

  if (args.patch.cta_link && /^(javascript:|data:|vbscript:)/i.test(args.patch.cta_link.trim())) {
    throw new Error("Link inseguro bloqueado pela política de segurança do Omni-Builder.");
  }

  const prevBlock = draftPage.blocks[targetIdx];
  const updatedBlock = {
    ...prevBlock,
    ...(args.patch.title !== undefined ? { title: args.patch.title } : {}),
    ...(args.patch.is_visible !== undefined ? { is_visible: args.patch.is_visible } : {}),
    config: {
      ...(prevBlock.config || {}),
      ...(args.patch.title !== undefined ? { title: args.patch.title } : {}),
      ...(args.patch.subtitle !== undefined ? { subtitle: args.patch.subtitle } : {}),
      ...(args.patch.description !== undefined ? { description: args.patch.description } : {}),
      ...(args.patch.cta_text !== undefined ? { cta_text: args.patch.cta_text } : {}),
      ...(args.patch.cta_link !== undefined ? { cta_link: args.patch.cta_link } : {}),
    },
  };
  draftPage.blocks[targetIdx] = updatedBlock;

  const validatedPage = OmniPageDocumentSchema.parse(draftPage);
  const nextSettings = {
    ...settings,
    omni_page_draft: validatedPage,
    omni_page: validatedPage,
  };

  const { error: updErr } = await ctx.supabase
    .from("experience_documents")
    .update({
      settings: nextSettings,
      updated_at: new Date().toISOString(),
    })
    .eq("id", doc.id)
    .eq("store_id", storeId);

  if (updErr) throw new Error(`Falha ao aplicar patch cirúrgico no documento: ${updErr.message}`);

  return {
    documentId: doc.id,
    blockId: args.blockId,
    updatedBlockType: updatedBlock.type,
    editorUrl: `/workspace/builder/${doc.id}/editor`,
    _summary: `Bloco "${args.blockId}" atualizado cirurgicamente no rascunho "${doc.title}".`,
  };
}
