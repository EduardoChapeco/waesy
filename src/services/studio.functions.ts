/**
 * studio.functions.ts — BFF Server Functions para Waesy Studio 3.0
 * Gestão de Projetos de Design Gráfico, Vídeo e Templates Oficiais.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient, getAnonServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { STAFF_ROLES } from "@/lib/identity-core";
import type {
  EscamasCarouselProject,
  EscamasSlide,
  StudioBrandProfile,
} from "@/types/studio-machine";
import { DEFAULT_BRAND_PROFILE } from "@/lib/builder/studio-machine-constants";
import { executeUnifiedAiCall } from "./api-orchestrator.functions";
import { buildCompanyAiContext } from "./company-ai-context.server";
import { formatCompanyAiContextForPrompt } from "@/lib/ai/niche-strategic-scopes";

// ============================================================
// Schemas & Types
// ============================================================

export const studioProjectTypeEnum = z.enum(["graphic", "video"]);
export type StudioProjectType = z.infer<typeof studioProjectTypeEnum>;

export interface StudioProjectDTO {
  id: string;
  store_id: string | null;
  user_id: string;
  title: string;
  project_type: StudioProjectType;
  aspect_ratio: string;
  canvas_data: Record<string, any>;
  thumbnail_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudioTemplateDTO {
  id: string;
  category: string;
  title: string;
  template_type: StudioProjectType;
  aspect_ratio: string;
  canvas_data: Record<string, any>;
  preview_url: string | null;
  is_featured: boolean;
  is_system: boolean;
  created_at: string;
}

// ============================================================
// Server Functions
// ============================================================

/**
 * 1. Lista todos os projetos salvos do usuário / loja
 */
export const listStudioProjects = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        store_id: z.string().uuid().optional(),
        project_type: studioProjectTypeEnum.optional(),
      })
      .optional(),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Não autenticado");
    const supabase = getServerClient();

    if (data?.store_id) {
      assertStoreAccess(identity, STAFF_ROLES, data.store_id);
    }

    let query = supabase
      .from("studio_projects")
      .select("*")
      .order("updated_at", { ascending: false });

    if (data?.store_id) {
      query = query.eq("store_id", data.store_id);
    } else if (identity.store_id) {
      query = query.or(`store_id.eq.${identity.store_id},and(store_id.is.null,user_id.eq.${identity.id})`);
    } else {
      query = query.is("store_id", null).eq("user_id", identity.id);
    }

    if (data?.project_type) {
      query = query.eq("project_type", data.project_type);
    }

    const { data: projects, error } = await query;

    if (error) {
      console.error("[studio.functions] Erro ao listar projetos:", error.message);
      return [] as StudioProjectDTO[];
    }

    return (projects || []) as StudioProjectDTO[];
  });

/**
 * 2. Carrega um projeto específico por ID
 */
export const getStudioProjectById = createServerFn({ method: "GET" })
  .validator(
    z.object({
      id: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Não autenticado");
    const supabase = getServerClient();

    const { data: project, error } = await supabase
      .from("studio_projects")
      .select("*")
      .eq("id", data.id)
      .or(
        identity.store_id
          ? `store_id.eq.${identity.store_id},and(store_id.is.null,user_id.eq.${identity.id})`
          : `and(store_id.is.null,user_id.eq.${identity.id})`,
      )
      .maybeSingle();

    if (error || !project) {
      return null;
    }

    return project as StudioProjectDTO;
  });

/**
 * 3. Salva ou atualiza um projeto no banco
 */
export const saveStudioProject = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid().optional(),
      title: z.string().min(1).default("Sem Título"),
      project_type: studioProjectTypeEnum.default("graphic"),
      aspect_ratio: z.string().default("1:1"),
      canvas_data: z.record(z.any()),
      thumbnail_url: z.string().nullable().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Não autenticado");
    const supabase = getServerClient();

    const projectFields = {
      title: data.title,
      project_type: data.project_type,
      aspect_ratio: data.aspect_ratio,
      canvas_data: data.canvas_data,
      thumbnail_url: data.thumbnail_url || null,
      updated_at: new Date().toISOString(),
    };
    const payload = {
      ...projectFields,
      store_id: identity.store_id || null,
      user_id: identity.id,
    };

    if (data.id) {
      const { data: updated, error } = await supabase
        .from("studio_projects")
        .update(projectFields)
        .eq("id", data.id)
        .or(
          identity.store_id
            ? `store_id.eq.${identity.store_id},and(store_id.is.null,user_id.eq.${identity.id})`
            : `and(store_id.is.null,user_id.eq.${identity.id})`,
        )
        .select("*")
        .single();

      if (error) {
        throw new Error("Erro ao atualizar projeto: " + error.message);
      }
      return updated as StudioProjectDTO;
    } else {
      const { data: created, error } = await supabase
        .from("studio_projects")
        .insert(payload)
        .select("*")
        .single();

      if (error) {
        throw new Error("Erro ao criar projeto: " + error.message);
      }
      return created as StudioProjectDTO;
    }
  });

/**
 * 4. Deleta um projeto
 */
export const deleteStudioProject = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Não autenticado");
    const supabase = getServerClient();

    const { error } = await supabase
      .from("studio_projects")
      .delete()
      .eq("id", data.id)
      .or(
        identity.store_id
          ? `store_id.eq.${identity.store_id},and(store_id.is.null,user_id.eq.${identity.id})`
          : `and(store_id.is.null,user_id.eq.${identity.id})`,
      );

    if (error) {
      throw new Error("Erro ao excluir projeto: " + error.message);
    }

    return { success: true };
  });

/**
 * 5. Lista templates oficiais do sistema
 */
export const listStudioTemplates = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        category: z.string().optional(),
        template_type: studioProjectTypeEnum.optional(),
      })
      .optional(),
  )
  .handler(async ({ data }) => {
    const supabase = getAnonServerClient();

    let query = supabase
      .from("studio_templates")
      .select("*")
      .order("is_featured", { ascending: false });

    if (data?.category && data.category !== "all") {
      query = query.eq("category", data.category);
    }

    if (data?.template_type) {
      query = query.eq("template_type", data.template_type);
    }

    const { data: templates, error } = await query;

    if (!error && templates && templates.length > 0) {
      return templates as StudioTemplateDTO[];
    }

    // Templates Canônicos Oficiais (Presets Universais de Nicho para Studio 3.0)
    const canonicals: StudioTemplateDTO[] = [
      {
        id: "tpl-veiculo-oferta",
        category: "veiculos",
        title: "Ficha Seminovos — Oferta e Parcelamento",
        template_type: "graphic",
        aspect_ratio: "1:1",
        preview_url: null,
        is_featured: true,
        is_system: true,
        created_at: new Date().toISOString(),
        canvas_data: {
          aspectRatio: "1:1",
          background: { type: "color", value: "#0B1120" },
          elements: [
            {
              id: "el-header-badge",
              type: "shape",
              layer: 2,
              zIndex: 1,
              position: { x: 50, y: 12 },
              size: { width: 88, height: 6 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: { shapeType: "badge", fill: "#1E293B", borderRadius: 8 },
            },
            {
              id: "el-category-text",
              type: "text",
              layer: 7,
              zIndex: 2,
              position: { x: 50, y: 12 },
              size: { width: 80, height: 5 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: {
                content: "VEÍCULO SELECIONADO • PRONTA ENTREGA",
                fontFamily: "Inter",
                fontSize: 14,
                fontWeight: 800,
                color: "#38BDF8",
                textAlign: "center",
                lineHeight: 1,
                letterSpacing: 2,
              },
            },
            {
              id: "el-title-vehicle",
              type: "text",
              layer: 7,
              zIndex: 3,
              position: { x: 50, y: 28 },
              size: { width: 90, height: 14 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: {
                content: "JEEP COMPASS 2.0 LIMITED 4X4",
                fontFamily: "Inter",
                fontSize: 32,
                fontWeight: 900,
                color: "#FFFFFF",
                textAlign: "center",
                lineHeight: 1.1,
                letterSpacing: -1,
              },
            },
            {
              id: "el-specs-vehicle",
              type: "text",
              layer: 7,
              zIndex: 4,
              position: { x: 50, y: 46 },
              size: { width: 85, height: 8 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: {
                content: "ANO 2022 • 38.000 KM • CÂMBIO AUTOMÁTICO • TETO SOLAR",
                fontFamily: "Inter",
                fontSize: 16,
                fontWeight: 600,
                color: "#94A3B8",
                textAlign: "center",
                lineHeight: 1.2,
                letterSpacing: 0.5,
              },
            },
            {
              id: "el-price-box",
              type: "shape",
              layer: 2,
              zIndex: 5,
              position: { x: 50, y: 72 },
              size: { width: 88, height: 22 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: { shapeType: "rectangle", fill: "#1E293B", borderRadius: 16 },
            },
            {
              id: "el-price-val",
              type: "text",
              layer: 7,
              zIndex: 6,
              position: { x: 50, y: 68 },
              size: { width: 80, height: 10 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: {
                content: "R$ 142.900",
                fontFamily: "Inter",
                fontSize: 40,
                fontWeight: 900,
                color: "#10B981",
                textAlign: "center",
                lineHeight: 1,
                letterSpacing: -1,
              },
            },
            {
              id: "el-installment-val",
              type: "text",
              layer: 7,
              zIndex: 7,
              position: { x: 50, y: 78 },
              size: { width: 80, height: 6 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: {
                content: "Entrada sugerida + Parcelas a partir de R$ 1.890",
                fontFamily: "Inter",
                fontSize: 14,
                fontWeight: 700,
                color: "#F8FAFC",
                textAlign: "center",
                lineHeight: 1,
                letterSpacing: 0,
              },
            },
          ],
        },
      },
      {
        id: "tpl-imovel-story",
        category: "imoveis",
        title: "Ficha Imobiliária — Story 9:16",
        template_type: "graphic",
        aspect_ratio: "9:16",
        preview_url: null,
        is_featured: true,
        is_system: true,
        created_at: new Date().toISOString(),
        canvas_data: {
          aspectRatio: "9:16",
          background: { type: "color", value: "#0F172A" },
          elements: [
            {
              id: "el-imovel-badge",
              type: "text",
              layer: 7,
              zIndex: 1,
              position: { x: 50, y: 8 },
              size: { width: 85, height: 4 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: {
                content: "OPORTUNIDADE EXCLUSIVA DE VENDA",
                fontFamily: "Inter",
                fontSize: 13,
                fontWeight: 800,
                color: "#F59E0B",
                textAlign: "center",
                lineHeight: 1,
                letterSpacing: 2,
              },
            },
            {
              id: "el-imovel-title",
              type: "text",
              layer: 7,
              zIndex: 2,
              position: { x: 50, y: 22 },
              size: { width: 88, height: 12 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: {
                content: "APARTAMENTO ALTO PADRÃO COM VISTA",
                fontFamily: "Inter",
                fontSize: 32,
                fontWeight: 900,
                color: "#FFFFFF",
                textAlign: "center",
                lineHeight: 1.1,
                letterSpacing: -0.5,
              },
            },
            {
              id: "el-imovel-specs",
              type: "text",
              layer: 7,
              zIndex: 3,
              position: { x: 50, y: 40 },
              size: { width: 85, height: 14 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: {
                content:
                  " 145m² de Área Privativa\n️ 3 Suítes com Varanda\n 2 Vagas de Garagem Cobertas\n‍️ Lazer Completo no Condomínio",
                fontFamily: "Inter",
                fontSize: 16,
                fontWeight: 600,
                color: "#E2E8F0",
                textAlign: "left",
                lineHeight: 1.6,
                letterSpacing: 0,
              },
            },
            {
              id: "el-imovel-price",
              type: "text",
              layer: 7,
              zIndex: 4,
              position: { x: 50, y: 80 },
              size: { width: 85, height: 8 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: {
                content: "R$ 980.000",
                fontFamily: "Inter",
                fontSize: 36,
                fontWeight: 900,
                color: "#10B981",
                textAlign: "center",
                lineHeight: 1,
                letterSpacing: -1,
              },
            },
          ],
        },
      },
      {
        id: "tpl-gastro-prato",
        category: "gastronomia",
        title: "Cardápio do Dia e Prato do Chef",
        template_type: "graphic",
        aspect_ratio: "1:1",
        preview_url: null,
        is_featured: true,
        is_system: true,
        created_at: new Date().toISOString(),
        canvas_data: {
          aspectRatio: "1:1",
          background: { type: "color", value: "#1C1917" },
          elements: [
            {
              id: "el-gastro-badge",
              type: "text",
              layer: 7,
              zIndex: 1,
              position: { x: 50, y: 15 },
              size: { width: 85, height: 5 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: {
                content: "ESPECIAL DO ALMOÇO • 11H30 ÀS 14H",
                fontFamily: "Inter",
                fontSize: 14,
                fontWeight: 800,
                color: "#EA580C",
                textAlign: "center",
                lineHeight: 1,
                letterSpacing: 2,
              },
            },
            {
              id: "el-gastro-title",
              type: "text",
              layer: 7,
              zIndex: 2,
              position: { x: 50, y: 35 },
              size: { width: 88, height: 16 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: {
                content: "PARMEGIANA DE FILÉ MIGNON",
                fontFamily: "Inter",
                fontSize: 34,
                fontWeight: 900,
                color: "#FAFAF9",
                textAlign: "center",
                lineHeight: 1.1,
                letterSpacing: -1,
              },
            },
            {
              id: "el-gastro-desc",
              type: "text",
              layer: 7,
              zIndex: 3,
              position: { x: 50, y: 56 },
              size: { width: 85, height: 8 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: {
                content: "Acompanha arroz branco soltinho e fritas crocantes artesanais.",
                fontFamily: "Inter",
                fontSize: 16,
                fontWeight: 500,
                color: "#A8A29E",
                textAlign: "center",
                lineHeight: 1.3,
                letterSpacing: 0,
              },
            },
            {
              id: "el-gastro-price",
              type: "text",
              layer: 7,
              zIndex: 4,
              position: { x: 50, y: 78 },
              size: { width: 85, height: 10 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: {
                content: "R$ 44,90",
                fontFamily: "Inter",
                fontSize: 42,
                fontWeight: 900,
                color: "#F97316",
                textAlign: "center",
                lineHeight: 1,
                letterSpacing: -1,
              },
            },
          ],
        },
      },
      {
        id: "tpl-turismo-story",
        category: "turismo",
        title: "Lâmina de Viagem — Story 9:16",
        template_type: "graphic",
        aspect_ratio: "9:16",
        preview_url: null,
        is_featured: true,
        is_system: true,
        created_at: new Date().toISOString(),
        canvas_data: {
          aspectRatio: "9:16",
          background: { type: "color", value: "#0C4A6E" },
          elements: [
            {
              id: "el-turismo-badge",
              type: "text",
              layer: 7,
              zIndex: 1,
              position: { x: 50, y: 10 },
              size: { width: 85, height: 5 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: {
                content: "PACOTE COMPLETO COM AÉREO",
                fontFamily: "Inter",
                fontSize: 13,
                fontWeight: 800,
                color: "#38BDF8",
                textAlign: "center",
                lineHeight: 1,
                letterSpacing: 2,
              },
            },
            {
              id: "el-turismo-dest",
              type: "text",
              layer: 7,
              zIndex: 2,
              position: { x: 50, y: 26 },
              size: { width: 88, height: 14 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: {
                content: "PATAGÔNIA & BARILOCHE",
                fontFamily: "Inter",
                fontSize: 34,
                fontWeight: 900,
                color: "#FFFFFF",
                textAlign: "center",
                lineHeight: 1.1,
                letterSpacing: -1,
              },
            },
            {
              id: "el-turismo-details",
              type: "text",
              layer: 7,
              zIndex: 3,
              position: { x: 50, y: 48 },
              size: { width: 85, height: 14 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: {
                content:
                  "️ Voo Ida e Volta Incluso\n 6 Noites em Hotel 4 Estrelas\n Traslados e Seguro Viagem\n️ Tour Circuito Chico e Cerro Catedral",
                fontFamily: "Inter",
                fontSize: 16,
                fontWeight: 600,
                color: "#E0F2FE",
                textAlign: "left",
                lineHeight: 1.6,
                letterSpacing: 0,
              },
            },
            {
              id: "el-turismo-parcelas",
              type: "text",
              layer: 7,
              zIndex: 4,
              position: { x: 50, y: 80 },
              size: { width: 85, height: 10 },
              rotation: 0,
              opacity: 1,
              locked: false,
              visible: true,
              properties: {
                content: "10x de R$ 489 sem juros",
                fontFamily: "Inter",
                fontSize: 26,
                fontWeight: 900,
                color: "#34D399",
                textAlign: "center",
                lineHeight: 1,
                letterSpacing: -0.5,
              },
            },
          ],
        },
      },
    ];

    if (data?.category && data.category !== "all") {
      return canonicals.filter((t) => t.category === data.category);
    }

    return canonicals;
  });

// ============================================================
// BRAND KIT — DNA Visual da Loja
// ============================================================

const BrandKitSaveSchema = z.object({
  colors: z.object({
    primary: z.string().regex(/^(?:#[0-9a-fA-F]{6})?$/),
    secondary: z.string().regex(/^(?:#[0-9a-fA-F]{6})?$/),
    accent: z.string().regex(/^(?:#[0-9a-fA-F]{6})?$/),
    background: z.string().regex(/^(?:#[0-9a-fA-F]{6})?$/),
    bg_light: z.string().regex(/^(?:#[0-9a-fA-F]{6})?$/),
    text: z.string().regex(/^(?:#[0-9a-fA-F]{6})?$/),
    text_light: z.string().regex(/^(?:#[0-9a-fA-F]{6})?$/),
    success: z.string().regex(/^(?:#[0-9a-fA-F]{6})?$/),
    warning: z.string().regex(/^(?:#[0-9a-fA-F]{6})?$/),
    danger: z.string().regex(/^(?:#[0-9a-fA-F]{6})?$/),
    palette: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).max(30),
  }),
  fonts: z.object({
    heading: z.string().max(100),
    body: z.string().max(100),
    mono: z.string().max(100),
    display: z.string().max(100),
  }),
  logos: z.object({
    main_url: z.string().url().nullable(),
    dark_url: z.string().url().nullable(),
    icon_url: z.string().url().nullable(),
    light_url: z.string().url().nullable(),
    cover_url: z.string().url().nullable(),
  }),
  voice: z.object({
    border_radius_scale: z.enum(["none", "small", "medium", "large", "pill"]),
    shadow_style: z.enum(["none", "subtle", "medium", "strong"]),
    animation_style: z.enum(["none", "smooth", "snappy", "playful"]),
    icon_set: z.enum(["lucide", "phosphor", "heroicons"]),
  }),
});

import type { BrandKitDTO } from "@/types/studio";
export type { BrandKitDTO };

/**
 * getBrandKit — Carrega o Brand Kit da loja autenticada
 */
export const getBrandKit = createServerFn({ method: "GET" })
  .validator(z.object({}).optional())
  .handler(async () => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);
    const supabase = getServerClient();

    if (!identity.store_id) return null;

    const { data, error } = await supabase
      .from("brand_kits")
      .select("*")
      .eq("store_id", identity.store_id)
      .maybeSingle();

    if (error) throw new Error(`Falha ao carregar a Identidade Visual da loja: ${error.message}`);
    if (data) return data as BrandKitDTO | null;

    // Fallback unificado para brand_dna_profiles (SSOT)
    try {
      const { data: dna } = await supabase
        .from("brand_dna_profiles")
        .select("*")
        .eq("store_id", identity.store_id)
        .maybeSingle();
      if (dna) {
        return {
          id: dna.id,
          store_id: dna.store_id,
          colors: dna.color_palette || {},
          fonts: dna.typography || {},
          logos: dna.logos || {},
          voice: {
            tone_of_voice: dna.tone_of_voice || "",
            tone_rules: dna.tone_rules || [],
            do_words: dna.do_words || [],
            dont_words: dna.forbidden_words || [],
          },
          analysis_status: dna.analysis_status,
          edited_by_human: dna.edited_by_human,
          updated_at: dna.updated_at,
        } as unknown as BrandKitDTO;
      }
    } catch {
      // Fallback defensivo
    }

    return null;
  });

/**
 * saveBrandKit — Persiste ou atualiza o Brand Kit via upsert
 */
export const saveBrandKit = createServerFn({ method: "POST" })
  .validator(BrandKitSaveSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const supabase = getServerClient();

    assertStoreAccess(identity);
    if (!identity.store_id) {
      throw new Error("Loja não identificada. Faça login novamente.");
    }

    const { data: currentStore, error: storeError } = await supabase
      .from("stores")
      .select("name")
      .eq("id", identity.store_id)
      .maybeSingle();
    if (storeError) throw new Error(`Falha ao ler a loja da Identidade Visual: ${storeError.message}`);
    const brandName = currentStore?.name?.trim();
    if (!brandName) throw new Error("Informe o nome real da loja antes de salvar a Identidade Visual.");

    const payload = {
      store_id: identity.store_id,
      brand_name: brandName,
      colors: data.colors,
      fonts: data.fonts,
      logos: data.logos,
      voice: data.voice,
      analysis_status: "human_edited",
      edited_by_human: true,
      updated_at: new Date().toISOString(),
    };

    const { data: brandKitResult, error: saveError } = await supabase
      .from("brand_kits")
      .upsert(payload, { onConflict: "store_id" })
      .select("*")
      .single();
    if (saveError) throw new Error(`Falha ao salvar a Identidade Visual: ${saveError.message}`);
    if (!brandKitResult) throw new Error("A Identidade Visual não foi persistida.");

    // Sincroniza logo com a loja e capa estritamente com o card do Places (directory_listings)
    if (data.logos && typeof data.logos === "object") {
      const storeUpdates: Record<string, any> = {};
      if (data.logos.main_url) {
        storeUpdates.logo_url = data.logos.main_url;
      }

      const { data: storeRecord, error: settingsReadError } = await supabase
        .from("stores")
        .select("settings")
        .eq("id", identity.store_id)
        .maybeSingle();
      if (settingsReadError)
        throw new Error(`Falha ao ler configurações da loja: ${settingsReadError.message}`);

      const mergedSettings = {
        ...(storeRecord?.settings || {}),
        ...(data.logos.cover_url ? { places_cover_url: data.logos.cover_url } : {}),
        ...(data.logos.main_url ? { logo_url: data.logos.main_url } : {}),
      };
      storeUpdates.settings = mergedSettings;

      if (Object.keys(storeUpdates).length > 0) {
        const { error: storeUpdateError } = await supabase
          .from("stores")
          .update(storeUpdates)
          .eq("id", identity.store_id);
        if (storeUpdateError)
          throw new Error(
            `Identidade Visual salva, mas não foi possível sincronizar a logo da loja: ${storeUpdateError.message}`,
          );
      }

      // Sincroniza atomicamente e exclusivamente com o card da empresa no Places (directory_listings)
      if (data.logos.cover_url) {
        const { error: coverSyncError } = await supabase
          .from("directory_listings")
          .update({ banner_url: data.logos.cover_url })
          .eq("store_id", identity.store_id);
        if (coverSyncError)
          throw new Error(
            `Identidade Visual salva, mas não foi possível sincronizar a capa no Guia: ${coverSyncError.message}`,
          );
      }
    }

    return brandKitResult;
  });

/**
 * generateBrandKitWithAI — Chama Edge Function para gerar paleta e fontes via IA
 */
export const generateBrandKitWithAI = createServerFn({ method: "POST" })
  .validator(z.object({ context_hint: z.string().optional() }).optional())
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);
    const supabase = getServerClient();

    if (!identity.store_id) throw new Error("Loja não identificada.");

    // Carrega contexto completo da empresa + colunas reais JSONB de briefings
    const [companyCtx, briefingRes] = await Promise.all([
      buildCompanyAiContext({
        storeId: identity.store_id,
        includeIbge: false,
        includeRegionalCompetitors: false,
      }).catch(() => null),
      supabase
        .from("briefings")
        .select("*")
        .eq("store_id", identity.store_id)
        .maybeSingle(),
    ]);

    const briefing = briefingRes?.data as Record<string, any> | null;
    const briefingIcp = (briefing?.ideal_customer_profile as Record<string, any>) || {};
    const briefingCompany = (briefing?.company as Record<string, any>) || briefingIcp.company || {};
    const briefingAudience = (briefing?.audience as Record<string, any>) || briefingIcp.audience || {};
    const briefingContent = (briefing?.content as Record<string, any>) || briefingIcp.content || {};

    const briefingContext = briefing
      ? {
          company_name: briefingCompany.name || briefing.title || companyCtx?.company.name || "",
          segment: briefingCompany.segment || briefing.business_model || companyCtx?.nicheScope.nicheLabel || "",
          brand_dna: briefingCompany.brand_dna || briefingAudience.personality || "",
          tone_of_voice: briefingContent.tone_of_voice || companyCtx?.strategicMemory.brandDna?.toneOfVoice || "",
          value_proposition: briefingCompany.value_proposition || "",
        }
      : {
          company_name: companyCtx?.company.name || "",
          segment: companyCtx?.nicheScope.nicheLabel || "",
          brand_dna: companyCtx?.strategicMemory.brandDna?.archetype || "",
          tone_of_voice: companyCtx?.strategicMemory.brandDna?.toneOfVoice || "",
        };

    const formattedContext = companyCtx
      ? formatCompanyAiContextForPrompt(companyCtx, {
          module: "brand_kit",
          includeCompetitors: false,
          includeCatalog: true,
          includeMemory: true,
        })
      : "";

    const aiPrompt = `Gere uma identidade visual completa (paleta harmônica acessível WCAG AA + recomendação tipográfica) em JSON estrito com chaves:
{
  "colors": { "primary": "#...", "secondary": "#...", "accent": "#...", "background": "#...", "surface": "#...", "text": "#..." },
  "typography": { "heading_font": "...", "body_font": "..." },
  "rationale": "explicação breve das escolhas"
}
${formattedContext ? `${formattedContext}\n\n` : ""}Contexto da marca: ${JSON.stringify({ ...briefingContext, context_hint: data?.context_hint || "" })}`;

    const aiResult = await executeUnifiedAiCall({
      prompt: aiPrompt,
      systemInstruction:
        `Você é um Diretor de Design especializado em sistemas de marca acessíveis WCAG AA para o nicho ${companyCtx?.nicheScope.nicheLabel || "comercial"}. Retorne estritamente JSON válido.`,
      preferredProvider: "gemini",
      jsonMode: true,
      expectJson: true,
      feature: "brand_kit_generation",
      storeId: identity.store_id,
      ownerId: identity.id || undefined,
      maxTokens: 900,
      temperature: 0.6,
    });

    const rawText = aiResult.text || aiResult.content || "";
    if (!aiResult.parsedJson && !rawText) {
      throw new Error("O provedor de IA não retornou uma resposta para geração de paleta.");
    }

    let generated: any = aiResult.parsedJson;
    if (!generated) {
      try {
        generated = JSON.parse(rawText);
      } catch (parseErr) {
        const { logSystemError } = await import("@/lib/logger");
        logSystemError({
          route: "studio.generateBrandPaletteAI",
          contractName: "generateBrandPaletteAI",
          error: parseErr,
          payload: { storeId: identity.store_id },
        });
        throw new Error("A resposta da IA não continha um JSON válido de paleta.");
      }
    }

    if (
      !generated ||
      typeof generated !== "object" ||
      !generated.colors ||
      typeof generated.colors !== "object"
    ) {
      throw new Error(
        "A geração IA não retornou uma paleta válida; nenhum valor substituto foi aplicado.",
      );
    }
    return generated;
  });

// ============================================================
// BRAND BRIEFING — DNA Estratégico da Marca
// ============================================================

export interface BrandBriefingDTO {
  id?: string;
  store_id?: string | null;
  company: Record<string, any>;
  audience: Record<string, any>;
  market: Record<string, any>;
  content: Record<string, any>;
  channels: any[];
  completeness_score: number;
  updated_at?: string;
}

/**
 * getBrandBriefing — Carrega o briefing estratégico da loja
 */
export const getBrandBriefing = createServerFn({ method: "GET" })
  .validator(z.object({}).optional())
  .handler(async () => {
    const identity = await getServerIdentity();
    const supabase = getServerClient();

    if (!identity.store_id) return null;
    assertStoreAccess(identity, ["owner", "admin", "manager", "editor"], identity.store_id);

    const { data, error } = await supabase
      .from("briefings")
      .select("*")
      .eq("store_id", identity.store_id)
      .maybeSingle();

    if (error) {
      console.error("[studio.functions] getBrandBriefing error:", error.message);
      return null;
    }

    if (!data) return null;

    const row = data as Record<string, any>;
    const icp = (row.ideal_customer_profile && typeof row.ideal_customer_profile === "object"
      ? row.ideal_customer_profile
      : {}) as Record<string, any>;

    return {
      id: row.id,
      store_id: row.store_id,
      company: row.company || icp.company || (row.title ? { name: row.title, segment: row.business_model || "" } : {}),
      audience: row.audience || icp.audience || {},
      market: row.market || icp.market || {},
      content: row.content || icp.content || {},
      channels: row.channels || icp.channels || [],
      completeness_score: Number(row.completeness_score ?? icp.completeness_score ?? 0),
      updated_at: row.updated_at,
    } as BrandBriefingDTO;
  });

/**
 * saveBrandBriefing — Persiste o briefing estratégico usando as colunas reais de public.briefings
 */
export const saveBrandBriefing = createServerFn({ method: "POST" })
  .validator(
    z.object({
      company: z.record(z.any()).optional(),
      audience: z.record(z.any()).optional(),
      market: z.record(z.any()).optional(),
      content: z.record(z.any()).optional(),
      channels: z.array(z.any()).optional(),
      completeness_score: z.number().min(0).max(100).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const supabase = getServerClient();

    if (!identity.store_id) throw new Error("Loja não identificada.");
    assertStoreAccess(identity, ["owner", "admin", "manager", "editor"], identity.store_id);

    const companyObj = data.company ?? {};
    const audienceObj = data.audience ?? {};
    const marketObj = data.market ?? {};
    const contentObj = data.content ?? {};
    const channelsArr = data.channels ?? [];
    const completeness = data.completeness_score ?? 0;

    const payload = {
      store_id: identity.store_id,
      title: String(companyObj.name || "Briefing Estratégico").trim() || "Briefing Estratégico",
      business_model: companyObj.segment ? String(companyObj.segment) : null,
      ideal_customer_profile: {
        company: companyObj,
        audience: audienceObj,
        market: marketObj,
        content: contentObj,
        channels: channelsArr,
        completeness_score: completeness,
      },
      updated_at: new Date().toISOString(),
    };

    const { data: existing } = await supabase
      .from("briefings")
      .select("id")
      .eq("store_id", identity.store_id)
      .maybeSingle();

    let savedBriefing: BrandBriefingDTO;
    if (existing?.id) {
      const { data: updated, error } = await supabase
        .from("briefings")
        .update(payload)
        .eq("id", existing.id)
        .select("*")
        .single();

      if (error) throw new Error("Erro ao atualizar Briefing: " + error.message);
      savedBriefing = updated as BrandBriefingDTO;
    } else {
      const { data: created, error } = await supabase
        .from("briefings")
        .insert(payload)
        .select("*")
        .single();

      if (error) throw new Error("Erro ao criar Briefing: " + error.message);
      savedBriefing = created as BrandBriefingDTO;
    }

    // Sincronização bilateral com brand_dna_profiles (preserva cores/logos/SWOT existentes)
    try {
      const contentObj = (data.content || {}) as Record<string, any>;
      const pillars = Array.isArray(contentObj.pillars)
        ? contentObj.pillars.map(String).filter(Boolean)
        : undefined;
      const avoidList =
        typeof contentObj.avoid_topics === "string" && contentObj.avoid_topics.trim()
          ? contentObj.avoid_topics
              .split(/[,;\n]+/)
              .map((s: string) => s.trim())
              .filter(Boolean)
          : undefined;
      const toneStr =
        typeof contentObj.tone_of_voice === "string" ? contentObj.tone_of_voice.trim() : "";

      if (toneStr || (pillars && pillars.length > 0) || (avoidList && avoidList.length > 0)) {
        const { data: existingDna } = await supabase
          .from("brand_dna_profiles")
          .select("id")
          .eq("store_id", identity.store_id)
          .maybeSingle();

        if (existingDna?.id) {
          await supabase
            .from("brand_dna_profiles")
            .update({
              ...(toneStr ? { tone_of_voice: toneStr } : {}),
              ...(pillars && pillars.length > 0 ? { content_pillars: pillars } : {}),
              ...(avoidList && avoidList.length > 0 ? { forbidden_words: avoidList } : {}),
              updated_at: new Date().toISOString(),
            })
            .eq("id", existingDna.id);
        }
      }
    } catch {
      // Não bloqueia salvamento do briefing
    }

    return savedBriefing;
  });

/**
 * generateBrandBriefingWithAI — Usa IA + contexto empresarial completo para preencher o briefing
 */
const BrandBriefingAiOutputSchema = z.object({
  brand_dna: z.string().trim().min(1),
  tagline: z.string().trim().optional().default(""),
  tone_of_voice: z.string().trim().min(1),
  target_audience: z.string().trim().optional().default(""),
  brand_personality: z.string().trim().optional().default(""),
  main_differentials: z.string().trim().min(1),
  value_proposition: z.string().trim().min(1),
  content_pillars: z.array(z.string().trim().min(1)).min(1),
  keywords: z.array(z.string().trim().min(1)).default([]),
  avoid_topics: z.string().trim().optional().default(""),
});

export const generateBrandBriefingWithAI = createServerFn({ method: "POST" })
  .validator(
    z
      .object({
        company_name: z.string().optional(),
        segment: z.string().optional(),
        target_audience: z.string().optional(),
        main_differentials: z.string().optional(),
      })
      .optional(),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();

    if (!identity.store_id) throw new Error("Loja não identificada.");
    assertStoreAccess(identity, ["owner", "admin", "manager", "editor"], identity.store_id);

    const companyCtx = await buildCompanyAiContext({
      storeId: identity.store_id,
      includeIbge: true,
      includeRegionalCompetitors: true,
      includeCatalog: true,
      includeStrategicMemory: true,
    }).catch(() => null);

    const formContext = {
      company_name: data?.company_name?.trim() || companyCtx?.company.name || "",
      segment: data?.segment?.trim() || companyCtx?.nicheScope.nicheLabel || "",
      target_audience: data?.target_audience?.trim() || "",
      main_differentials: data?.main_differentials?.trim() || "",
    };

    const formattedContext = companyCtx
      ? formatCompanyAiContextForPrompt(companyCtx, {
          module: "briefing",
          includeCompetitors: true,
          includeCatalog: true,
          includeMemory: true,
        })
      : "";

    const aiResult = await executeUnifiedAiCall({
      prompt: `${formattedContext ? `${formattedContext}\n\n` : ""}Dados informados no formulário atual:\n${JSON.stringify(formContext)}\n\nGere um Briefing Estratégico nichado e aderente aos fatos reais em JSON estrito com exatamente estas chaves:\n{\n  "brand_dna": "síntese da essência e posicionamento da marca",\n  "tagline": "frase curta de posicionamento",\n  "tone_of_voice": "descrição prática do tom de voz",\n  "target_audience": "perfil do público-alvo na região",\n  "brand_personality": "3 a 5 traços de personalidade",\n  "main_differentials": "diferenciais reais ou hipóteses explícitas frente aos concorrentes locais",\n  "value_proposition": "proposta de valor central",\n  "content_pillars": ["pilar 1", "pilar 2", "pilar 3", "pilar 4"],\n  "keywords": ["palavra-chave 1", "palavra-chave 2", "palavra-chave 3", "palavra-chave 4", "palavra-chave 5"],\n  "avoid_topics": "termos ou abordagens que a marca deve evitar"\n}`,
      systemInstruction:
        `Você é um Estrategista de Marca Sênior especialista no nicho ${companyCtx?.nicheScope.nicheLabel || "empresarial"}. Use somente os dados reais cadastrados da empresa, endereço/região, catálogo e concorrentes locais; quando algo for inferência, sinalize como hipótese sem inventar estatísticas. Retorne exclusivamente JSON válido em português do Brasil.`,
      preferredProvider: "gemini",
      jsonMode: true,
      expectJson: true,
      feature: "brand_briefing_generation",
      storeId: identity.store_id,
      ownerId: identity.id || undefined,
      maxTokens: 1400,
      temperature: 0.4,
    });

    const rawText = aiResult.text || aiResult.content || "";
    if (!aiResult.parsedJson && !rawText) {
      throw new Error("Serviço de IA indisponível para gerar o briefing estratégico.");
    }

    try {
      const rawObj = aiResult.parsedJson ?? JSON.parse(rawText);
      const parsed = BrandBriefingAiOutputSchema.safeParse(rawObj);
      if (!parsed.success) {
        throw new Error(`Esquema de briefing inválido: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
      }
      return parsed.data;
    } catch (parseErr) {
      const { logSystemError } = await import("@/lib/logger");
      logSystemError({
        route: "studio.generateBrandBriefingAI",
        contractName: "generateBrandBriefingAI",
        error: parseErr,
        payload: { storeId: identity.store_id },
      });
      throw new Error(
        parseErr instanceof Error
          ? `Erro ao interpretar o briefing retornado pela IA: ${parseErr.message}`
          : "Erro ao interpretar o briefing retornado pela IA.",
      );
    }
  });

export interface SocialCardResultDTO {
  format: "story_9_16" | "feed_1_1" | "banner_16_9";
  dimensions: { width: number; height: number };
  svgMarkup: string;
  shareUrl: string;
  whatsappShareText: string;
}

/**
 * generateSocialStoryCard — Gera dinamicamente artes no formato Stories (9:16) e Feed (1:1)
 * com fotografia, preço, branding da loja e QR Code para postagem direta em redes sociais.
 */
export const generateSocialStoryCard = createServerFn({ method: "POST" })
  .validator(
    z.object({
      title: z.string().min(1),
      subtitle: z.string().optional(),
      priceCents: z.number().int().optional(),
      imageUrl: z.string().url().optional().nullable(),
      storeName: z.string().min(1),
      targetUrl: z.string().url(),
      format: z.enum(["story_9_16", "feed_1_1", "banner_16_9"]).default("story_9_16"),
      theme: z.enum(["dark", "light", "brand", "swiss", "cyber", "gourmet"]).default("dark"),
    }),
  )
  .handler(async ({ data }): Promise<SocialCardResultDTO> => {
    const isStory = data.format === "story_9_16";
    const isBanner = data.format === "banner_16_9";
    const width = isStory ? 1080 : isBanner ? 1200 : 1080;
    const height = isStory ? 1920 : isBanner ? 630 : 1080;

    const formattedPrice = data.priceCents
      ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
          data.priceCents / 100,
        )
      : null;

    let bgColor = data.theme === "light" ? "#f8fafc" : "#09090b";
    let bgEndColor = data.theme === "light" ? "#e2e8f0" : "#18181b";
    let textColor = data.theme === "light" ? "#0f172a" : "#fafafa";
    let mutedColor = data.theme === "light" ? "#64748b" : "#a1a1aa";
    let cardBg = data.theme === "light" ? "rgba(255,255,255,0.92)" : "rgba(24,24,27,0.88)";
    let cardBorder = data.theme === "light" ? "#cbd5e1" : "#27272a";
    let accentColor = "#f59e0b";
    let fontPrimary = "-apple-system, BlinkMacSystemFont, 'Inter', 'SF Pro Display', sans-serif";

    if (data.theme === "swiss") {
      bgColor = "#ffffff";
      bgEndColor = "#f1f5f9";
      textColor = "#09090b";
      mutedColor = "#475569";
      cardBg = "#ffffff";
      cardBorder = "#09090b";
      accentColor = "#e11d48";
    } else if (data.theme === "cyber") {
      bgColor = "#050508";
      bgEndColor = "#0f172a";
      textColor = "#f8fafc";
      mutedColor = "#94a3b8";
      cardBg = "rgba(15, 23, 42, 0.9)";
      cardBorder = "#38bdf8";
      accentColor = "#06b6d4";
    } else if (data.theme === "gourmet") {
      bgColor = "#1c1917";
      bgEndColor = "#292524";
      textColor = "#f5f5f4";
      mutedColor = "#a8a29e";
      cardBg = "rgba(41, 37, 36, 0.9)";
      cardBorder = "#78716c";
      accentColor = "#d97706";
    }

    // Gera SVG responsivo vetorial com design avançado
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
      <defs>
        <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${bgColor}"/>
          <stop offset="100%" stop-color="${bgEndColor}"/>
        </linearGradient>
        <clipPath id="imgClip">
          <rect x="80" y="${isStory ? 280 : 160}" width="${width - 160}" height="${isStory ? 900 : height - 440}" rx="32" ry="32" />
        </clipPath>
      </defs>

      <!-- Fundo -->
      <rect width="${width}" height="${height}" fill="url(#bgGrad)" />

      <!-- Cabeçalho / Loja com Squircle Suave -->
      <g transform="translate(80, ${isStory ? 140 : 80})">
        <rect width="48" height="48" rx="14" fill="${accentColor}" />
        <text x="24" y="32" font-family="${fontPrimary}" font-size="22" font-weight="900" fill="#ffffff" text-anchor="middle">W</text>
        <text x="64" y="32" font-family="${fontPrimary}" font-size="28" font-weight="800" fill="${textColor}">${data.storeName}</text>
      </g>

      <!-- Imagem do Produto/Passeio (se houver) com Enquadramento Fiel -->
      ${
        data.imageUrl
          ? `<image href="${data.imageUrl}" x="80" y="${isStory ? 280 : 160}" width="${width - 160}" height="${isStory ? 900 : height - 440}" preserveAspectRatio="xMidYMid slice" clip-path="url(#imgClip)" />`
          : `<rect x="80" y="${isStory ? 280 : 160}" width="${width - 160}" height="${isStory ? 900 : height - 440}" rx="32" fill="${cardBg}" stroke="${cardBorder}" stroke-width="2" />`
      }

      <!-- Card Inferior de Preço e Título -->
      <g transform="translate(80, ${isStory ? 1240 : height - 240})">
        <rect width="${width - 160}" height="${isStory ? 560 : 180}" rx="32" fill="${cardBg}" stroke="${cardBorder}" stroke-width="2" />
        
        <!-- Preço Destaque -->
        ${
          formattedPrice
            ? `<g transform="translate(48, 70)">
                <rect width="280" height="64" rx="16" fill="${accentColor}" />
                <text x="140" y="42" font-family="${fontPrimary}" font-size="32" font-weight="900" fill="#ffffff" text-anchor="middle">${formattedPrice}</text>
              </g>`
            : ""
        }

        <!-- Título -->
        <text x="48" y="${formattedPrice ? (isStory ? 200 : 120) : 100}" font-family="${fontPrimary}" font-size="${isStory ? 44 : 34}" font-weight="900" fill="${textColor}">
          ${data.title.slice(0, 45)}
        </text>

        <!-- Subtítulo / Chamada -->
        <text x="48" y="${formattedPrice ? (isStory ? 260 : 155) : 140}" font-family="${fontPrimary}" font-size="24" font-weight="500" fill="${mutedColor}">
          ${(data.subtitle || "Escaneie o QR Code ou acesse o link para comprar").slice(0, 60)}
        </text>

        <!-- Rodapé do Card: Call To Action -->
        ${
          isStory
            ? `<g transform="translate(48, 420)">
                <rect width="${width - 256}" height="80" rx="24" fill="${textColor}" />
                <text x="${(width - 256) / 2}" y="50" font-family="${fontPrimary}" font-size="28" font-weight="800" fill="${bgColor}" text-anchor="middle">
                  Comprar Online no Waesy
                </text>
              </g>`
            : ""
        }
      </g>
    </svg>`;

    const whatsappShareText = formattedPrice
      ? `Confira "${data.title}" por ${formattedPrice} na loja ${data.storeName}: ${data.targetUrl}`
      : `Confira "${data.title}" na loja ${data.storeName}: ${data.targetUrl}`;

    return {
      format: data.format,
      dimensions: { width, height },
      svgMarkup: svg,
      shareUrl: data.targetUrl,
      whatsappShareText,
    };
  });

// ============================================================
// STUDIO MACHINE  ESCAMAS CAROUSEL GENERATOR (1-CLICK MINING)
// ============================================================

export interface GeneratedCarouselResultDTO {
  projectId: string;
  title: string;
  project: EscamasCarouselProject;
}

/**
 * generateCarouselFromMinedContent
 * Sintetiza automaticamente um carrossel 1080x1350 com sistema ESCAMAS (8 camadas)
 * a partir de matérias de notícias mineradas, editais do PNCP, vagas de emprego ou eventos.
 */
export const generateCarouselFromMinedContent = createServerFn({ method: "POST" })
  .validator(
    z.object({
      contentType: z.enum(["noticias", "licitacoes", "eventos", "empregos"]),
      itemId: z.string().optional(),
      title: z.string().min(1),
      summary: z.string().default(""),
      coverUrl: z.string().optional().nullable(),
      details: z.record(z.any()).optional(),
      storeId: z.string().optional(),
    }),
  )
  .handler(async ({ data }): Promise<GeneratedCarouselResultDTO> => {
    const identity = await getServerIdentity();
    if (!identity.id) {
      throw new Error("Autenticação necessária para gerar carrossel.");
    }
    const targetStoreId = data.storeId || identity.store_id;
    if (targetStoreId) {
      assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
    }
    const supabase = getServerClient();

    // 1. Carrega DNA da Marca (Brand Kit & Briefing)
    let brandProfile: StudioBrandProfile = { ...DEFAULT_BRAND_PROFILE };

    if (targetStoreId) {
      const { data: brandKit } = await supabase
        .from("brand_kits")
        .select("*")
        .eq("store_id", targetStoreId)
        .maybeSingle();

      const { data: storeInfo } = await supabase
        .from("stores")
        .select("name, slug, logo_url")
        .eq("id", targetStoreId)
        .maybeSingle();

      if (storeInfo) {
        brandProfile.name = storeInfo.name;
        brandProfile.handle = `@${storeInfo.slug || "waesystore"}`;
        if (storeInfo.logo_url) brandProfile.logoUrl = storeInfo.logo_url;
      }

      if (brandKit?.colors) {
        const c = brandKit.colors as Record<string, any>;
        if (c.primary) brandProfile.primaryColor = c.primary;
        if (c.secondary) brandProfile.secondaryColor = c.secondary;
        if (c.accent) brandProfile.accentColor = c.accent;
      }

      if (brandKit?.fonts) {
        const f = brandKit.fonts as Record<string, any>;
        if (f.heading) brandProfile.fontHeading = f.heading;
        if (f.body) brandProfile.fontBody = f.body;
      }
    }

    // 2. Extrai Pauta & Roteirização Narrativa por Tipo de Conteúdo
    const slides: EscamasSlide[] = [];
    const coverImage = data.coverUrl || "/brand-logo.png";

    if (data.contentType === "licitacoes") {
      const orgao = data.details?.orgao || data.details?.orgao_nome || "Órgão Público";
      const valor =
        data.details?.valor_total_formatado || data.details?.valor_estimado || "Sob Consulta";
      const municipio = data.details?.municipio || "Municipal";
      const objeto = data.summary || data.title;

      // Slide 1: Capa
      slides.push({
        id: crypto.randomUUID(),
        slide_number: 1,
        layout_type: "escamas_layered",
        role_in_narrative: "hook",
        text_content: {
          badge: "PNCP Transparência",
          kicker: `${municipio} • AVISO PÚBLICO`,
          headline: data.title.slice(0, 70),
          body: `Nova contratação e oportunidade aberta por ${orgao}.`,
        },
        background_url: coverImage,
        background_opacity: 0.28,
        layers: [
          {
            id: crypto.randomUUID(),
            type: "atmospheric",
            url: "",
            x: 50,
            y: 30,
            scale: 1,
            rotation: 0,
            opacity: 0.8,
            zIndex: 1,
            title: "Glow Cívico",
          },
        ],
      });

      // Slide 2: Objeto & Valor
      slides.push({
        id: crypto.randomUUID(),
        slide_number: 2,
        layout_type: "escamas_layered",
        role_in_narrative: "numbers",
        text_content: {
          badge: "Valores & Prazos",
          kicker: "MONTANTE ESTIMADO",
          headline: valor,
          body: `Objeto: ${objeto.slice(0, 180)}...`,
        },
        background_url: coverImage,
        background_opacity: 0.15,
        layers: [],
      });

      // Slide 3: Participação Local
      slides.push({
        id: crypto.randomUUID(),
        slide_number: 3,
        layout_type: "escamas_layered",
        role_in_narrative: "impact",
        text_content: {
          badge: "Oportunidade Local",
          kicker: "EMPRESAS & PRESTADORES",
          headline: "QUEM PODE PARTICIPAR?",
          body: "Fornecedores habilitados, empresas regionais e microempreendedores podem apresentar propostas oficiais no portal do governo.",
        },
        background_url: coverImage,
        background_opacity: 0.12,
        layers: [],
      });

      // Slide 4: CTA
      slides.push({
        id: crypto.randomUUID(),
        slide_number: 4,
        layout_type: "escamas_layered",
        role_in_narrative: "cta",
        text_content: {
          badge: "Acesso Livre",
          kicker: "EDITAL COMPLETO",
          headline: "CONSULTE OS DOCUMENTOS",
          body: "Acesse os anexos e prazos completos no Radar PNCP da plataforma Waesy.",
          cta_text: "Ver Edital no Waesy",
        },
        background_url: coverImage,
        background_opacity: 0.2,
        layers: [],
      });
    } else if (data.contentType === "empregos") {
      const empresa = data.details?.company || data.details?.company_name || "Empresa Contratante";
      const salario = data.details?.salary_range || "A combinar";
      const local = data.details?.location || "Presencial / Híbrido";

      // Slide 1: Capa
      slides.push({
        id: crypto.randomUUID(),
        slide_number: 1,
        layout_type: "escamas_layered",
        role_in_narrative: "hook",
        text_content: {
          badge: "Oportunidade de Trabalho",
          kicker: `${local} • VAGA ABERTA`,
          headline: data.title.slice(0, 65),
          body: `Processo seletivo aberto para contratação imediata na região.`,
        },
        background_url: coverImage,
        background_opacity: 0.3,
        layers: [],
      });

      // Slide 2: Empresa & Remuneração
      slides.push({
        id: crypto.randomUUID(),
        slide_number: 2,
        layout_type: "escamas_layered",
        role_in_narrative: "details",
        text_content: {
          badge: "Condições & Benefícios",
          kicker: empresa.toUpperCase(),
          headline: salario,
          body: (
            data.summary ||
            "Envie seu currículo ou preencha a ficha oficial de candidatura diretamente pelo link da vaga."
          ).slice(0, 180),
        },
        background_url: coverImage,
        background_opacity: 0.15,
        layers: [],
      });

      // Slide 3: CTA
      slides.push({
        id: crypto.randomUUID(),
        slide_number: 3,
        layout_type: "escamas_layered",
        role_in_narrative: "cta",
        text_content: {
          badge: "Candidatura",
          kicker: "ENVIE SEU CURRÍCULO",
          headline: "CANDIDATE-SE AGORA",
          body: "Acesse a vaga no Waesy Empregos e encaminhe seu contato para a equipe de recrutamento.",
          cta_text: "Acessar Vaga",
        },
        background_url: coverImage,
        background_opacity: 0.22,
        layers: [],
      });
    } else {
      // Notícias e Eventos Gerais
      const sections =
        (data.details?.ai_structured_sections as Array<{ subtitle: string; content: string }>) ||
        [];

      // Slide 1: Capa
      slides.push({
        id: crypto.randomUUID(),
        slide_number: 1,
        layout_type: "escamas_layered",
        role_in_narrative: "hook",
        text_content: {
          badge: "Giro de Notícias",
          kicker: "DESTAQUE EDITORIAL",
          headline: data.title.slice(0, 75),
          body: data.summary.slice(0, 140) + "...",
        },
        background_url: coverImage,
        background_opacity: 0.32,
        layers: [
          {
            id: crypto.randomUUID(),
            type: "atmospheric",
            url: "",
            x: 50,
            y: 40,
            scale: 1,
            rotation: 0,
            opacity: 0.7,
            zIndex: 1,
            title: "Luz de Foco",
          },
        ],
      });

      // Slide 2: Contexto Central
      const sec1 = sections[0] || { subtitle: "O Que Aconteceu", content: data.summary };
      slides.push({
        id: crypto.randomUUID(),
        slide_number: 2,
        layout_type: "escamas_layered",
        role_in_narrative: "context",
        text_content: {
          badge: "Entenda o Caso",
          kicker: "CONTEXTO & FATOS",
          headline: sec1.subtitle.slice(0, 50).toUpperCase(),
          body: sec1.content.slice(0, 220) + (sec1.content.length > 220 ? "..." : ""),
        },
        background_url: coverImage,
        background_opacity: 0.16,
        layers: [],
      });

      // Slide 3: Desdobramento ou Segunda Seção
      const sec2 = sections[1] || {
        subtitle: "Impacto Local",
        content: "Confira as repercussões e desdobramentos desta reportagem na comunidade.",
      };
      slides.push({
        id: crypto.randomUUID(),
        slide_number: 3,
        layout_type: "escamas_layered",
        role_in_narrative: "depth",
        text_content: {
          badge: "Repercussão",
          kicker: "ANÁLISE",
          headline: sec2.subtitle.slice(0, 50).toUpperCase(),
          body: sec2.content.slice(0, 220) + (sec2.content.length > 220 ? "..." : ""),
        },
        background_url: coverImage,
        background_opacity: 0.14,
        layers: [],
      });

      // Slide 4: CTA
      slides.push({
        id: crypto.randomUUID(),
        slide_number: 4,
        layout_type: "escamas_layered",
        role_in_narrative: "cta",
        text_content: {
          badge: "Matéria Completa",
          kicker: "LEITURA RECOMENDADA",
          headline: "LEIA A REPORTAGEM NA ÍNTEGRA",
          body: "Acesse o portal Waesy Notícias para ler todos os detalhes, fotos e fontes oficiais.",
          cta_text: "Ler no Waesy",
        },
        background_url: coverImage,
        background_opacity: 0.25,
        layers: [],
      });
    }

    // 3. Monta o Objeto Completo do Projeto de Carrossel
    const carouselProject: EscamasCarouselProject = {
      id: crypto.randomUUID(),
      topic: data.title,
      goal: data.contentType === "licitacoes" ? "civic_impact" : "education",
      brand: brandProfile,
      slides,
      title: `Carrossel: ${data.title.slice(0, 40)}`,
      createdAt: Date.now(),
      visualStyle: "escamas_ultra",
      generationMode: "escamas",
      source_type:
        data.contentType === "licitacoes"
          ? "pncp_bid"
          : data.contentType === "empregos"
            ? "job_post"
            : "mined_news",
      source_id: data.itemId,
    };

    // 4. Persiste no banco Supabase na tabela studio_projects
    const { data: savedProject, error } = await supabase
      .from("studio_projects")
      .insert({
        title: carouselProject.title,
        project_type: "graphic",
        aspect_ratio: "4:5",
        canvas_data: carouselProject as any,
        thumbnail_url: coverImage,
        store_id: targetStoreId || null,
        user_id: identity.id || null,
      })
      .select("id, title")
      .single();

    if (error) {
      console.error("[studio.functions] Falha ao salvar studio_project no banco:", error.message);
      throw new Error("Não foi possível persistir o projeto Studio. Tente novamente.");
    }

    if (!savedProject?.id) {
      throw new Error("O projeto Studio não retornou um identificador persistido.");
    }
    const finalId = savedProject.id;
    carouselProject.id = finalId;

    return {
      projectId: finalId,
      title: carouselProject.title,
      project: carouselProject,
    };
  });

// ============================================================
// PUBLICAÇÃO SOCIAL & STORIES DIRETO DO STUDIO ESCAMAS
// ============================================================

export const publishStudioCarouselToSocial = createServerFn({ method: "POST" })
  .validator(
    z.object({
      projectId: z.string().optional().nullable(),
      title: z.string().min(1).max(300),
      destination: z.enum(["feed", "story", "both"]).default("feed"),
      aspectRatio: z.string().default("portrait_4_5"),
      coverImageUrl: z.string().url().optional().nullable(),
      slideImages: z.array(z.string().url()).optional().default([]),
      caption: z.string().optional().nullable(),
      hashtags: z.array(z.string()).default([]),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity.id) {
      throw new Error("Autenticação necessária para publicar carrossel.");
    }
    if (identity.store_id) {
      assertStoreAccess(identity, STAFF_ROLES, identity.store_id);
    }
    const storeId = identity.store_id;

    let createdPostId: string | null = null;
    let createdStoryId: string | null = null;

    const mediaList =
      data.slideImages && data.slideImages.length > 0
        ? data.slideImages
        : data.coverImageUrl
          ? [data.coverImageUrl]
          : [];

    // 1. Publicação no Feed Social da Comunidade
    if (data.destination === "feed" || data.destination === "both") {
      const { data: postData, error: postErr } = await supabase
        .from("posts")
        .insert({
          store_id: storeId || null,
          author_id: identity.id,
          content_text: data.caption || data.title,
          media_urls: mediaList,
          layout_style: "carousel",
          post_type: "instagram_carousel",
          status: "published",
        })
        .select("id")
        .single();

      if (postErr) {
        console.warn("[studio.functions] Aviso ao criar post no feed:", postErr.message);
      } else {
        createdPostId = postData?.id || null;
      }
    }

    // 2. Publicação como Story de Vitrine
    if ((data.destination === "story" || data.destination === "both") && mediaList.length > 0) {
      const { data: storyData, error: storyErr } = await supabase
        .from("stories")
        .insert({
          store_id: storeId || null,
          author_profile_id: identity.id,
          media_url: mediaList[0],
          link_cta: "Ver no Studio",
          duration_seconds: 15,
          niche: "geral",
          hashtags: data.hashtags,
          status: "active",
          expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        })
        .select("id")
        .single();

      if (storyErr) {
        console.warn("[studio.functions] Aviso ao criar story:", storyErr.message);
      } else {
        createdStoryId = storyData?.id || null;
      }
    }

    const wantsFeed = data.destination === "feed" || data.destination === "both";
    const wantsStory = (data.destination === "story" || data.destination === "both") && mediaList.length > 0;
    if (wantsFeed && !createdPostId) {
      throw new Error("Falha ao publicar carrossel no Feed Social.");
    }
    if (wantsStory && !createdStoryId && !wantsFeed) {
      throw new Error("Falha ao publicar carrossel nos Stories.");
    }

    return {
      success: Boolean(createdPostId || createdStoryId),
      postId: createdPostId,
      storyId: createdStoryId,
      destination: data.destination,
      message:
        data.destination === "both"
          ? "Carrossel publicado com sucesso no Feed Social e nos Stories!"
          : data.destination === "story"
            ? "Story publicado na vitrine da loja com validade de 24 horas!"
            : "Carrossel publicado no feed da comunidade com layout imersivo!",
    };
  });

// ============================================================
// REFINAMENTO DE TEXTO DO SLIDE COM IA ORQUESTRADA (BYOK / POOL)
// ============================================================

export interface RefinedSlideOption {
  tone: string;
  badge: string;
  kicker: string;
  headline: string;
  body: string;
  cta_text?: string;
  rationale: string;
}

export async function internalRefineSlideTextWithAI(input: {
  headline: string;
  body?: string;
  badge?: string;
  kicker?: string;
  niche?: string;
  brandName?: string;
  targetTone?:
    "direct_punchy" | "journalistic_editorial" | "persuasive_cta" | "educational_authority";
}): Promise<RefinedSlideOption[]> {
  const targetTone = input.targetTone || "journalistic_editorial";
  const identity = await getServerIdentity().catch(() => null);
  const companyCtx =
    identity?.store_id
      ? await buildCompanyAiContext({
          storeId: identity.store_id,
          includeIbge: false,
          includeRegionalCompetitors: false,
          includeCatalog: false,
          includeStrategicMemory: true,
        }).catch(() => null)
      : null;

  const resolvedNicheLabel = companyCtx?.nicheScope.nicheLabel || input.niche || "geral";
  const resolvedBrandName = companyCtx?.company.name || input.brandName || "Waesy";
  const complianceRules =
    companyCtx?.nicheScope.copyComplianceRules.length
      ? `\n6. Regras de conformidade do nicho (${resolvedNicheLabel}): ${companyCtx.nicheScope.copyComplianceRules.join(" | ")}.`
      : "";
  const forbiddenNote =
    companyCtx?.strategicMemory.brandDna?.forbiddenWords.length
      ? `\n7. Palavras proibidas da marca (NÃO USAR): ${companyCtx.strategicMemory.brandDna.forbiddenWords.join(", ")}.`
      : "";

  const systemPrompt = `Você é o Diretor Criativo e Redator Sênior do Waesy Studio (sistema de carrosséis editoriais no padrão Instagram/LinkedIn de alta conversão).
Sua missão é refinar e elevar os textos de um slide de carrossel, tornando-o atraente, direto, sem prolixidade e com forte apelo visual.
Regras Invioláveis:
1. Badge: máximo 3 palavras (ex: OFICIAL, GUIA PRÁTICO, Giro Regional).
2. Kicker: 1 a 3 palavras em caixa alta (ex: TRANSPARÊNCIA PÚBLICA, ECONOMIA LOCAL, OPORTUNIDADE).
3. Headline (Manchete): título de alto impacto, claro e magnético (máximo 12 palavras).
4. Body (Texto de apoio): direto, conciso, fluido, máximo 40 palavras, ideal para leitura rápida no feed.
5. Rationale: uma frase explicando por que esta versão converte e engaja.${complianceRules}${forbiddenNote}
Retorne estritamente um JSON com array de 3 opções (variants) com chaves: badge, kicker, headline, body, cta_text, tone, rationale.`;

  const userPrompt = `Analise o texto atual do slide e gere 3 variações refinadas:
- Nicho: ${resolvedNicheLabel}
- Marca: ${resolvedBrandName}${companyCtx?.territory.locationLabel ? `\n- Localização: ${companyCtx.territory.locationLabel}` : ""}${companyCtx?.strategicMemory.brandDna?.toneOfVoice ? `\n- Tom da marca: ${companyCtx.strategicMemory.brandDna.toneOfVoice}` : ""}
- Tom solicitado: ${targetTone}
- Badge Atual: ${input.badge || "Nenhum"}
- Kicker Atual: ${input.kicker || "Nenhum"}
- Headline Atual: ${input.headline}
- Body Atual: ${input.body || "Nenhum"}

Retorne APENAS um objeto JSON no seguinte formato:
{
  "variants": [
    {
      "tone": "Impacto & Curto",
      "badge": "...",
      "kicker": "...",
      "headline": "...",
      "body": "...",
      "cta_text": "...",
      "rationale": "..."
    },
    {
      "tone": "Jornalístico & Editorial",
      "badge": "...",
      "kicker": "...",
      "headline": "...",
      "body": "...",
      "cta_text": "...",
      "rationale": "..."
    },
    {
      "tone": "Persuasivo & CTA",
      "badge": "...",
      "kicker": "...",
      "headline": "...",
      "body": "...",
      "cta_text": "...",
      "rationale": "..."
    }
  ]
}`;

  try {
    const aiResult = await executeUnifiedAiCall({
      prompt: userPrompt,
      systemInstruction: systemPrompt,
      preferredProvider: "gemini",
      jsonMode: true,
      maxTokens: 1200,
      temperature: 0.7,
    });

    if (aiResult.text) {
      const parsed = JSON.parse(aiResult.text);
      if (Array.isArray(parsed.variants) && parsed.variants.length > 0) {
        return parsed.variants;
      }
    }
    throw new Error("A resposta da IA não conteve variações válidas.");
  } catch (err: any) {
    try {
      const { logSystemError } = await import("@/lib/logger");
      logSystemError({
        route: "studio.internalRefineSlideTextWithAI",
        contractName: "internalRefineSlideTextWithAI",
        error: err,
        payload: { niche: input.niche, targetTone },
      });
    } catch (err) { console.warn("[studio.functions] non-blocking operation failed:", err); }
    throw new Error(
      `Falha ao refinar slide com IA: ${err?.message || "serviço de IA indisponível no momento."}`,
    );
  }
}

export const refineSlideTextWithAI = createServerFn({ method: "POST" })
  .validator(
    z.object({
      headline: z.string().min(1, "A manchete é obrigatória para refinamento"),
      body: z.string().optional(),
      badge: z.string().optional(),
      kicker: z.string().optional(),
      niche: z.string().optional(),
      brandName: z.string().optional(),
      targetTone: z
        .enum([
          "direct_punchy",
          "journalistic_editorial",
          "persuasive_cta",
          "educational_authority",
        ])
        .optional(),
    }),
  )
  .handler(async ({ data }): Promise<{ success: boolean; variants: RefinedSlideOption[] }> => {
    const identity = await getServerIdentity();
    if (!identity.id) {
      throw new Error("Autenticação necessária para refinar slide com IA.");
    }
    const variants = await internalRefineSlideTextWithAI(data);
    return { success: true, variants };
  });
