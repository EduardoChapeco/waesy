import { createServerFn } from "@tanstack/react-start";
import { sanitizePostgrestFilterValue } from "@/lib/postgrest-sanitize";
import { z } from "zod";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity, requireStaff, resolveTenantStoreId, STAFF_ROLES } from "@/lib/server-access";
import { enforceRateLimit } from "@/lib/rate-limiter";
import type { Json } from "@/integrations/supabase/types";
import { getIdentity } from "./identity.functions";
import { executeUnifiedAiCall } from "./api-orchestrator.functions";
import { extractJsonFromAiText, inferMimeTypeFromFileName } from "@/lib/ai/multimodal-payload";
import {
  interpolateContractVariables,
  autoPositionSignatureFieldsFromContent,
} from "@/lib/contracts/contract-semantic-dictionary";
import { buildGfmMarkdownTable, compileContractDocument } from "@/lib/contracts/contract-compiler";
import {
  formatDynamicFieldLabel,
  formatFieldPrimitiveValue,
  normalizeCustomFieldMap,
} from "@/lib/niches/unified-field-bridge";
import {
  recordContractAuditEvent,
  resolveLegalDocumentSignedUrl,
} from "./contracts-vault.functions";
import { resolveViewedStatusTransition } from "@/lib/contracts/contract-vault-rules";

async function rollbackGeneratedContract(
  supabase: ReturnType<typeof getServerClient>,
  contractId: string,
): Promise<void> {
  const { data: versions } = await supabase
    .from("contract_versions")
    .select("id")
    .eq("contract_id", contractId);
  const versionIds = (versions || []).map((version: { id: string }) => version.id);
  if (versionIds.length > 0) {
    await supabase.from("signature_envelopes").delete().in("contract_version_id", versionIds);
    await supabase.from("contract_versions").delete().in("id", versionIds);
  }
  await supabase.from("contracts").delete().eq("id", contractId);
}

export const ContractCategoryBaseEnum = z.enum([
  "real_estate_rental",
  "real_estate_sale",
  "vehicle_sale",
  "vehicle_consignation",
  "service_agreement",
  "employment",
  "general_deal",
  "legal_retainer",
  "tourism_package",
  "medical_aesthetic_consent",
  "fashion_retail",
  "pos_retail",
  "equipment_loan",
]);

export const ContractCategoryEnum = z.preprocess(
  (val) => (val === "tourism" ? "tourism_package" : val),
  ContractCategoryBaseEnum,
);

// ─── Tipagens Canônicas de Posicionamento Visual & Despacho Multi-Canal ───────

export interface SignatureFieldDTO {
  id: string;
  signerIndex: number;
  signerEmail?: string;
  type:
    | "signature"
    | "initials"
    | "name"
    | "cpf"
    | "rg"
    | "cnpj"
    | "company_name"
    | "role_title"
    | "email"
    | "phone"
    | "address"
    | "city_state"
    | "date"
    | "datetime"
    | "text"
    | "number"
    | "checkbox"
    | "stamp";
  page: number; // 1-indexed
  x: number; // Porcentagem 0-100 do container
  y: number; // Porcentagem 0-100 do container
  width: number; // Porcentagem de largura (ex: 22%)
  height: number; // Porcentagem de altura (ex: 6%)
  repeatMode?: "page" | "all" | "all_except_last";
  label?: string;
}

export interface ObserverDTO {
  name: string;
  email: string;
  phone?: string;
  role?: string;
}

export interface DispatchSettingsDTO {
  signing_order: "parallel" | "sequential";
  send_reminders: boolean;
  reminder_days: number;
  auth_mark_position: "footer" | "header" | "side";
  auth_mark_size: "standard" | "compact" | "mini";
  force_signature_appearance: boolean;
  delivery_channels: ("email" | "whatsapp" | "sms" | "direct_link")[];
}

export interface OcrContractExtractionResult {
  name: string | null;
  document: string | null;
  documentType: "cnh" | "rg" | "passport" | "cpf" | "other";
  birthDate: string | null;
  nationality: string | null;
  documentExpiry: string | null;
  address: string | null;
  suggestedClauses: string[];
  rawText: string;
  confidence: "high" | "medium" | "low";
}

// ─── Criação de Contrato com Suporte a Posicionamento Visual & Canais ─────────

export const createContract = createServerFn({ method: "POST" })
  .validator(
    z.object({
      dealId: z.string().uuid().optional(),
      storeId: z.string().uuid().optional(),
      entityType: z.string().optional(),
      entityId: z.string().optional(),
      folderId: z.string().uuid().optional(),
      title: z.string().min(3),
      category: ContractCategoryEnum,
      contentMarkdown: z.string().min(10),
      clauses: z.array(z.record(z.any())).optional().default([]),
      variables: z.record(z.any()).optional().default({}),
      signatureFields: z.array(z.any()).optional().default([]),
      pageCount: z.number().int().min(1).optional().default(1),
      sourceFileUrl: z.string().optional(),
      sourceFileName: z.string().max(260).optional(),
      sourceFileMime: z.string().max(160).optional(),
      dispatchSettings: z.record(z.any()).optional(),
      observers: z.array(z.any()).optional().default([]),
      metadata: z.record(z.any()).optional(),
      isWhatsappNative: z.boolean().optional().default(false),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await requireStaff();
    if (input.storeId && input.storeId !== identity.store_id) {
      throw new Error("A loja do contrato não corresponde ao tenant autenticado.");
    }

    const defaultDispatch: DispatchSettingsDTO = {
      signing_order: "parallel",
      send_reminders: true,
      reminder_days: 3,
      auth_mark_position: "footer",
      auth_mark_size: "standard",
      force_signature_appearance: false,
      delivery_channels: ["email", "whatsapp"],
    };

    const { data: contract, error: contractErr } = await supabase
      .from("contracts")
      .insert({
        deal_id: input.dealId || null,
        store_id: identity.store_id,
        entity_type: input.entityType || null,
        entity_id: input.entityId || null,
        folder_id: input.folderId || null,
        creator_id: identity.id,
        title: input.title,
        category: input.category,
        status: "draft",
        current_version: 1,
        dispatch_settings: input.dispatchSettings || defaultDispatch,
        observers: input.observers || [],
        ...(input.metadata ? { metadata: { store_id: identity.store_id, ...input.metadata } as Json } : {}),
        is_whatsapp_native: input.isWhatsappNative || false,
      })
      .select()
      .single();

    if (contractErr) {
      console.error("[contracts] Error creating contract:", contractErr);
      throw new Error("Erro ao criar contrato.");
    }

    const { data: version, error: versionErr } = await supabase
      .from("contract_versions")
      .insert({
        contract_id: contract.id,
        version_number: 1,
        title: input.title,
        content_markdown: input.contentMarkdown,
        clauses: input.clauses,
        variables: input.variables,
        signature_fields: input.signatureFields,
        page_count: input.pageCount,
        source_file_url: input.sourceFileUrl || null,
        source_file_name: input.sourceFileName || null,
        source_file_mime: input.sourceFileMime || null,
        is_sealed: false,
      })
      .select()
      .single();

    if (versionErr) {
      throw new Error("Erro ao criar primeira versão do contrato.");
    }

    await recordContractAuditEvent(supabase, {
      contractId: contract.id,
      storeId: identity.store_id,
      action: "CREATED",
      actorProfile: identity.id,
      payloadHash: version.id,
      metadata: {
        title: input.title,
        category: input.category,
        has_source_file: Boolean(input.sourceFileUrl),
      },
    });

    return { contract, version };
  });

// ─── Atualização de Rascunho de Contrato & Posicionamento de Tags ─────────────

export const updateContractDraft = createServerFn({ method: "POST" })
  .validator(
    z.object({
      contractId: z.string().uuid(),
      versionId: z.string().uuid(),
      title: z.string().min(3).optional(),
      category: ContractCategoryEnum.optional(),
      contentMarkdown: z.string().optional(),
      clauses: z.array(z.record(z.any())).optional(),
      variables: z.record(z.any()).optional(),
      signatureFields: z.array(z.any()).optional(),
      pageCount: z.number().int().min(1).optional(),
      sourceFileUrl: z.string().nullable().optional(),
      sourceFileName: z.string().max(260).nullable().optional(),
      sourceFileMime: z.string().max(160).nullable().optional(),
      dispatchSettings: z.record(z.any()).optional(),
      observers: z.array(z.any()).optional(),
      folderId: z.string().uuid().nullable().optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await requireStaff();

    const { data: ownedContract, error: ownershipErr } = await supabase
      .from("contracts")
      .select("id, category")
      .eq("id", input.contractId)
      .eq("creator_id", identity.id)
      .maybeSingle();
    if (ownershipErr || !ownedContract)
      throw new Error("Contrato não encontrado ou acesso negado.");

    const { data: editableVersion, error: editableVersionErr } = await supabase
      .from("contract_versions")
      .select("id")
      .eq("id", input.versionId)
      .eq("contract_id", ownedContract.id)
      .eq("is_sealed", false)
      .maybeSingle();
    if (editableVersionErr || !editableVersion)
      throw new Error("Versão não encontrada ou já selada.");

    // 1. Atualiza metadados do contrato se fornecidos
    const contractUpdate: Record<string, any> = { updated_at: new Date().toISOString() };
    if (input.title) contractUpdate.title = input.title;
    if (input.category) {
      // Preserva category='tourism' para manter compatibilidade com RPCs públicas /contrato/$token
      contractUpdate.category =
        ownedContract.category === "tourism" && input.category === "tourism_package"
          ? "tourism"
          : input.category;
    }
    if (input.dispatchSettings) contractUpdate.dispatch_settings = input.dispatchSettings;
    if (input.observers !== undefined) contractUpdate.observers = input.observers;
    if (input.folderId !== undefined) contractUpdate.folder_id = input.folderId;

    const { data: updatedDraft, error: cErr } = await supabase
      .from("contracts")
      .update(contractUpdate)
      .eq("id", input.contractId)
      .select("id")
      .maybeSingle();

    if (cErr || !updatedDraft) {
      console.error("[contracts] Error updating contract draft:", cErr);
      throw new Error("Erro ao atualizar contrato.");
    }

    // 2. Atualiza a versão do contrato se for rascunho (não selado)
    const versionUpdate: Record<string, any> = {};
    if (input.title) versionUpdate.title = input.title;
    if (input.contentMarkdown !== undefined) {
      versionUpdate.content_markdown = input.contentMarkdown;
      const hashBuffer = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(input.contentMarkdown),
      );
      versionUpdate.hash_sha256 = Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
    if (input.clauses !== undefined) versionUpdate.clauses = input.clauses;
    if (input.variables !== undefined) versionUpdate.variables = input.variables;
    if (input.signatureFields !== undefined) versionUpdate.signature_fields = input.signatureFields;
    if (input.pageCount !== undefined) versionUpdate.page_count = input.pageCount;
    if (input.sourceFileUrl !== undefined) versionUpdate.source_file_url = input.sourceFileUrl;
    if (input.sourceFileName !== undefined) versionUpdate.source_file_name = input.sourceFileName;
    if (input.sourceFileMime !== undefined) versionUpdate.source_file_mime = input.sourceFileMime;

    if (Object.keys(versionUpdate).length > 0) {
      const { data: updatedVersion, error: vErr } = await supabase
        .from("contract_versions")
        .update(versionUpdate)
        .eq("id", input.versionId)
        .eq("contract_id", input.contractId)
        .eq("is_sealed", false)
        .select("id")
        .maybeSingle();

      if (vErr || !updatedVersion) {
        console.error("[contracts] Error updating contract version:", vErr);
        throw new Error("Erro ao atualizar campos do contrato.");
      }
    }

    return { success: true };
  });

// ─── Selagem Criptográfica SHA-256 & Despacho Multi-Canal (WhatsApp/Email/SMS) ─

export const sealAndIssueContract = createServerFn({ method: "POST" })
  .validator(
    z.object({
      contractId: z.string().uuid(),
      versionId: z.string().uuid(),
      signatureFields: z.array(z.record(z.any())).max(200).optional(),
      signers: z
        .array(
          z
            .object({
              name: z.string().trim().min(2).max(200),
              email: z.string().trim().email().max(320),
              phone: z.string().trim().max(40).optional(),
              cpf: z.string().trim().max(40).optional(),
              role: z.string().trim().min(2).max(48).regex(/^[a-z0-9_]+$/).default("party"),
              authLevel: z.enum(["basic", "advanced", "qualified"]).default("basic"),
              dispatchChannel: z.enum(["email", "whatsapp", "sms", "direct_link"]).default("email"),
              signingOrderIndex: z.number().int().min(1).max(50).default(1),
              colorCode: z
                .string()
                .trim()
                .regex(/^#[0-9a-fA-F]{6}$/)
                .default(TOKEN_HEX.blue600),
              requireFacialBiometrics: z.boolean().default(false),
              requireCpfConfirmation: z.boolean().default(false),
              profileId: z.string().uuid().optional(),
            })
            .strict(),
        )
        .min(1)
        .max(50),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const actor = await requireStaff();
    if (!actor.id || !actor.store_id) {
      throw new Error("É necessário um contexto de loja autorizado para selar o contrato.");
    }

    // Service-role reads are explicitly constrained to the authenticated tenant.
    const { data: contract, error: contractError } = await supabase
      .from("contracts")
      .select("id, creator_id, store_id, current_version, status")
      .eq("id", input.contractId)
      .eq("creator_id", actor.id)
      .eq("store_id", actor.store_id)
      .maybeSingle();

    if (contractError || !contract) {
      throw new Error("Contrato não encontrado ou sem permissão para selar.");
    }

    const { data: version, error: vErr } = await supabase
      .from("contract_versions")
      .select(
        "id, contract_id, version_number, title, content_markdown, clauses, signature_fields, is_sealed, sealed_at, hash_sha256",
      )
      .eq("id", input.versionId)
      .eq("contract_id", contract.id)
      .maybeSingle();

    if (vErr || !version) throw new Error("Versão do contrato não encontrada.");
    if (contract.current_version !== version.version_number) {
      throw new Error("A versão solicitada não é a versão corrente do contrato.");
    }
    if (!["draft", "reviewing", "sealed", "signing", "sent"].includes(contract.status)) {
      throw new Error("O contrato não está num estado que permita iniciar a assinatura.");
    }
    if (version.is_sealed || version.sealed_at) {
      throw new Error("Esta versão já foi selada e não pode receber novos envelopes.");
    }

    const finalFields =
      input.signatureFields ??
      (Array.isArray(version.signature_fields) ? version.signature_fields : []);

    // Hash the exact database snapshot that the transaction below revalidates under row locks.
    const textBuffer = new TextEncoder().encode(
      version.content_markdown +
        JSON.stringify(version.clauses ?? []) +
        JSON.stringify(finalFields),
    );
    const hashBuffer = await crypto.subtle.digest("SHA-256", textBuffer);
    const hashHex = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    const rpcSigners = input.signers.map((signer) => {
      const normalizedRole =
        signer.role === "witness" || signer.role === "guarantor" ? signer.role : "party";
      return {
        name: signer.name,
        email: signer.email,
        phone: signer.phone || null,
        cpf: signer.cpf || null,
        role: normalizedRole,
        authLevel: signer.authLevel,
        dispatchChannel: signer.dispatchChannel,
        signingOrderIndex: signer.signingOrderIndex,
        colorCode: signer.colorCode,
        requireFacialBiometrics: signer.requireFacialBiometrics,
        requireCpfConfirmation: signer.requireCpfConfirmation,
        profileId: signer.profileId || null,
      };
    });

    const { data: rpcData, error: rpcError } = await supabase.rpc("seal_and_issue_contract", {
      p_contract_id: contract.id,
      p_version_id: version.id,
      p_actor_id: actor.id,
      p_store_id: actor.store_id,
      p_expected_content_markdown: version.content_markdown,
      p_expected_clauses: version.clauses,
      p_expected_signature_fields: version.signature_fields,
      p_hash_sha256: hashHex,
      p_signature_fields: finalFields as Json,
      p_signers: rpcSigners as Json,
    });

    if (rpcError) {
      console.error("[contracts] Atomic seal RPC failed:", rpcError.code, rpcError.message);
      throw new Error(
        rpcError.message
          ? `Não foi possível selar o contrato: ${rpcError.message}`
          : "Não foi possível selar o contrato nem criar os envelopes.",
      );
    }

    if (!rpcData || typeof rpcData !== "object" || Array.isArray(rpcData)) {
      throw new Error("A operação de selagem não retornou uma confirmação válida.");
    }
    const result = rpcData as Record<string, Json>;
    const rawEnvelopes = result.envelopes;
    if (
      result.status !== "sealed" ||
      result.contract_id !== contract.id ||
      result.contract_version_id !== version.id ||
      result.contract_status !== "signing" ||
      result.hash_sha256 !== hashHex ||
      !Array.isArray(rawEnvelopes) ||
      rawEnvelopes.length !== rpcSigners.length
    ) {
      throw new Error("A selagem não foi confirmada com todos os envelopes esperados.");
    }
    const envelopes = rawEnvelopes.filter(
      (item): item is Record<string, Json> =>
        item !== null && typeof item === "object" && !Array.isArray(item),
    );
    if (
      envelopes.length !== rpcSigners.length ||
      envelopes.some((env) => typeof env.id !== "string" || typeof env.signing_token !== "string")
    ) {
      throw new Error("A selagem não retornou todos os envelopes persistidos.");
    }

    // Monta links de assinatura direta e link de despacho via WhatsApp
    const enrichedEnvelopes = (envelopes || []).map((env) => {
      const phone = typeof env.signer_phone === "string" ? env.signer_phone : "";
      const signerName = typeof env.signer_name === "string" ? env.signer_name : "Signatário";
      const cleanPhone = phone.replace(/\D/g, "");
      const signingUrl = `/assinar/${env.signing_token}`;
      const fullUrl = `https://waesy.com${signingUrl}`;
      const waMsg = encodeURIComponent(
        `Olá ${signerName}, seu documento "${version.title}" está pronto para assinatura eletrônica jurídica:\n\n${fullUrl}\n\nAbra o link no celular para assinar em poucos toques.`,
      );
      const whatsappDirectLink = cleanPhone ? `https://wa.me/${cleanPhone}?text=${waMsg}` : null;

      return {
        ...env,
        signingUrl,
        fullUrl,
        whatsappDirectLink,
      };
    });

    await recordContractAuditEvent(supabase, {
      contractId: contract.id,
      storeId: actor.store_id,
      action: "ISSUED",
      actorProfile: actor.id,
      payloadHash: hashHex,
      metadata: {
        version_id: version.id,
        signer_count: rpcSigners.length,
      },
    });

    return {
      status: "sealed",
      hashSha256: hashHex,
      envelopes: enrichedEnvelopes,
    };
  });

// ─── Extração Inteligente de Documentos via OCR Multimodal (Gemini Vision) ────

export const extractContractDataFromOcr = createServerFn({ method: "POST" })
  .validator(
    z.object({
      base64: z.string().max(12_000_000, "Imagem excede o limite de 9 MB."),
      mimeType: z.string().trim().max(120).default("image/jpeg"),
    }),
  )
  .handler(async ({ data: input }): Promise<OcrContractExtractionResult> => {
    const identity = await requireStaff();
    enforceRateLimit(`${identity.store_id}:${identity.id}`, "ai_generation");

    const { prepareHybridDocument, LARGE_FAST_TEXT_THRESHOLD_CHARS } = await import(
      "./hybrid-document-ocr.server"
    );
    const { mergeHybridOcrPayloads, sanitizeOcrPayloadDeep } = await import(
      "@/lib/ai/ocr-payload-sanitizer"
    );

    const prepared = await prepareHybridDocument(
      { base64: input.base64, mimeType: input.mimeType || "image/jpeg" },
      { minCharsSinglePage: 25 },
    );
    const mechanicalText = prepared.mechanicalText;
    const originalVisualImages = prepared.primaryVisionPayloads;
    const useFastTextFirst =
      prepared.hasReliableMechanicalText &&
      mechanicalText.length <= LARGE_FAST_TEXT_THRESHOLD_CHARS;

    const systemPrompt = `Você é o Agente Especialista em OCR e Extração de Documentos Oficiais Brasileiros da Waesy Platform (Padrão BigTech).
Sua missão é extrair com precisão cirúrgica os dados de CNH, RG, Passaporte ou contratos comerciais escaneados.
Retorne ESTRITAMENTE um JSON com este formato (sem markdown \`\`\`json):
{
  "name": "<Nome completo do titular ou null>",
  "document": "<Número do documento limpo ou formatado>",
  "documentType": "<uma das opções: 'cnh', 'rg', 'passport', 'cpf', 'other'>",
  "birthDate": "<YYYY-MM-DD ou null>",
  "nationality": "<Brasileira ou outra nacionalidade ou null>",
  "documentExpiry": "<YYYY-MM-DD ou null>",
  "address": "<Endereço completo se houver ou null>",
  "suggestedClauses": ["<resumo de obrigações ou cláusulas identificadas no documento se for contrato>"],
  "rawText": "<texto legível resumido em até 200 caracteres>",
  "confidence": "<'high', 'medium' ou 'low'>"
}`;

    const userPrompt = useFastTextFirst
      ? `Analise o texto extraído deste documento oficial ou contrato e retorne os dados cadastrais estruturados:\n\n${mechanicalText.slice(0, 20_000)}`
      : `Analise a imagem/documento oficial ou contrato anexado e extraia os dados cadastrais estruturados.`;

    const isContractExtractUseful = (p: Partial<OcrContractExtractionResult> | null | undefined) =>
      Boolean(p?.name || p?.document || (Array.isArray(p?.suggestedClauses) && p.suggestedClauses.length > 0));

    const normalizeContractOcrResult = (
      raw: Partial<OcrContractExtractionResult>,
    ): OcrContractExtractionResult => {
      const allowedDocTypes = new Set(["cnh", "rg", "passport", "cpf", "other"]);
      const rawDocType = String(raw.documentType || "").trim().toLowerCase();
      const documentType = (
        allowedDocTypes.has(rawDocType) ? rawDocType : "other"
      ) as OcrContractExtractionResult["documentType"];

      const allowedConf = new Set(["high", "medium", "low"]);
      const rawConf = String(raw.confidence || "").trim().toLowerCase();
      const confidence = (
        allowedConf.has(rawConf) ? rawConf : "medium"
      ) as OcrContractExtractionResult["confidence"];

      return {
        name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : null,
        document:
          raw.document !== undefined && raw.document !== null && String(raw.document).trim()
            ? String(raw.document).trim()
            : null,
        documentType,
        birthDate:
          typeof raw.birthDate === "string" && raw.birthDate.trim() ? raw.birthDate.trim() : null,
        nationality:
          typeof raw.nationality === "string" && raw.nationality.trim()
            ? raw.nationality.trim()
            : null,
        documentExpiry:
          typeof raw.documentExpiry === "string" && raw.documentExpiry.trim()
            ? raw.documentExpiry.trim()
            : null,
        address: typeof raw.address === "string" && raw.address.trim() ? raw.address.trim() : null,
        suggestedClauses: Array.isArray(raw.suggestedClauses)
          ? raw.suggestedClauses.map((c) => String(c || "").trim()).filter(Boolean)
          : [],
        rawText:
          typeof raw.rawText === "string"
            ? raw.rawText.trim().slice(0, 400)
            : mechanicalText.slice(0, 200),
        confidence,
      };
    };

    try {
      let parsed: Partial<OcrContractExtractionResult> = {};
      if (useFastTextFirst) {
        try {
          const textRes = await executeUnifiedAiCall({
            systemPrompt,
            userPrompt,
            images: [],
            taskType: "fast_json",
            preferredProvider: "groq",
            storeId: identity.store_id || undefined,
            ownerId: identity.id,
            responseFormat: "json_object",
            expectJson: true,
            temperature: 0.1,
          });
          const rawTextParsed =
            textRes.parsedJson ?? extractJsonFromAiText(textRes.text || textRes.content || "");
          if (rawTextParsed && typeof rawTextParsed === "object") {
            parsed = sanitizeOcrPayloadDeep(rawTextParsed) as Partial<OcrContractExtractionResult>;
          }
        } catch (textErr) {
          console.warn("[extractContractDataFromOcr] Camada texto falhou, escalando para Visão IA:", textErr);
        }
      }

      if (!isContractExtractUseful(parsed) && originalVisualImages.length > 0) {
        const runVisionPass = async (payloads: Array<{ mimeType: string; base64: string }>) => {
          const aiRes = await executeUnifiedAiCall({
            systemPrompt,
            userPrompt: `Analise visualmente a imagem/documento oficial ou contrato anexado e extraia os dados cadastrais estruturados.${
              mechanicalText ? `\n\nTexto auxiliar:\n${mechanicalText.slice(0, 12_000)}` : ""
            }`,
            images: payloads,
            taskType: "ocr",
            preferredProvider: "gemini",
            storeId: identity.store_id || undefined,
            ownerId: identity.id,
            responseFormat: "json_object",
            expectJson: true,
            temperature: 0.1,
          });
          const rawParsed =
            aiRes.parsedJson ?? extractJsonFromAiText(aiRes.text || aiRes.content || "");
          return rawParsed && typeof rawParsed === "object"
            ? (sanitizeOcrPayloadDeep(rawParsed) as Partial<OcrContractExtractionResult>)
            : null;
        };

        let visionParsed: Partial<OcrContractExtractionResult> | null = null;
        try {
          visionParsed = await runVisionPass(originalVisualImages);
        } catch (primaryVisionErr) {
          if (prepared.fallbackImagePages.length > 0) {
            visionParsed = await runVisionPass(prepared.fallbackImagePages.slice(0, 8));
          } else {
            throw primaryVisionErr;
          }
        }

        if (!isContractExtractUseful(visionParsed) && prepared.fallbackImagePages.length > 0) {
          visionParsed =
            (await runVisionPass(prepared.fallbackImagePages.slice(0, 8)).catch(() => null)) ||
            visionParsed;
        }

        if (visionParsed) {
          parsed = mergeHybridOcrPayloads(
            parsed as Record<string, any>,
            visionParsed as Record<string, any>,
          ) as Partial<OcrContractExtractionResult>;
        }
      }

      if (!isContractExtractUseful(parsed)) {
        throw new Error("A imagem não apresentou dados cadastrais ou contratuais legíveis.");
      }
      return normalizeContractOcrResult(parsed);
    } catch (err: any) {
      throw new Error(
        `Falha na leitura OCR do documento: ${err?.message || "provedor de visão indisponível"}.`,
      );
    }
  });

export interface OcrBatchPayerItem {
  personType: "pf" | "pj";
  name: string;
  legalName: string;
  document: string;
  rg: string;
  birthDate: string;
  phone: string;
  email: string;
  address: string;
  cityState: string;
  legalRepresentativeName: string;
  legalRepresentativeCpf: string;
  isAlsoTraveler: boolean;
}

export interface OcrBatchPassengerItem {
  name: string;
  document: string;
  birthDate: string;
  boardingPoint: string;
}

export interface OcrBatchContractPackageResult {
  payers: OcrBatchPayerItem[];
  passengers: OcrBatchPassengerItem[];
  package: {
    reservationCode: string;
    operatorName: string;
    destination: string;
    departureDate: string;
    returnDate: string;
    items: string[];
    totalCents: number;
    paymentMethod: string;
    paymentConditions: string;
  };
  suggestedClauses: string[];
  storeExcluded: {
    name: string;
    cnpj: string;
  };
}

export const extractContractPackageFromOcrBatch = createServerFn({ method: "POST" })
  .validator(
    z.object({
      files: z
        .array(
          z.object({
            base64: z.string().max(15_000_000, "Arquivo excede o limite de 11 MB."),
            mimeType: z.string().trim().max(120).default("image/jpeg"),
            fileName: z.string().trim().max(255).optional(),
          }),
        )
        .min(1, "Envie ao menos 1 arquivo para leitura OCR.")
        .max(12, "Máximo de 12 arquivos por lote."),
    }),
  )
  .handler(async ({ data: input }): Promise<OcrBatchContractPackageResult> => {
    const identity = await requireStaff();
    enforceRateLimit(`${identity.store_id}:${identity.id}`, "ai_generation");
    const supabase = getServerClient();

    const { data: storeRow } = await supabase
      .from("stores")
      .select("name, cnpj, email")
      .eq("id", identity.store_id)
      .maybeSingle();

    const excludedName = String(storeRow?.name || "").trim();
    const excludedCnpj = String(storeRow?.cnpj || "").replace(/\D+/g, "");

    const { prepareHybridDocumentBatch } = await import("./hybrid-document-ocr.server");
    const { mergeHybridOcrPayloads, sanitizeOcrPayloadDeep } = await import(
      "@/lib/ai/ocr-payload-sanitizer"
    );
    const { sanitizeAiExtractionPayload } = await import("@/lib/contracts/contract-parties-model");

    const batch = await prepareHybridDocumentBatch(
      input.files.map((f) => ({
        base64: f.base64,
        mimeType: f.mimeType || "image/jpeg",
        fileName: f.fileName,
      })),
      { minCharsSinglePage: 25, maxFiles: 12 },
    );
    const combinedMechanicalText = batch.combinedMechanicalText;
    const allOriginalFiles = batch.allOriginalVisualPayloads;

    const exclusionNotice = [
      excludedName ? `Nome da empresa contratada (EXCLUIR de clientes/viajantes): "${excludedName}"` : "",
      excludedCnpj ? `CNPJ da empresa contratada (EXCLUIR de clientes/viajantes): "${storeRow?.cnpj}"` : "",
      storeRow?.email ? `E-mail da contratada (EXCLUIR): "${storeRow.email}"` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const systemPrompt = `Você é um auditor sênior de contratos e documentos comerciais/turísticos (Motor OCR Supervisionado).
Analise TODOS os arquivos enviados em conjunto (RG/CNH, Passaportes, Cartão CNPJ, Comprovantes de Pagamento, Cotações/Vouchers).
${exclusionNotice ? `\nREGRA CRÍTICA ANTI-COLISÃO (CONTRATADA):\n${exclusionNotice}\nNUNCA classifique a empresa contratada acima ou seus sócios/funcionários citados como emissora como pagador, contratante ou passageiro.\n` : ""}
REGRAS DE EXTRAÇÃO COMPLETA:
1. Extraia TODOS os pagadores/contratantes encontrados (incluindo múltiplos titulares, co-pagadores de cartão de crédito ou financiamento distintos), nunca apenas o primeiro.
2. Extraia TODOS os passageiros/viajantes com CPF/RG/Passaporte e data de nascimento no formato DD/MM/AAAA.
3. No campo paymentConditions, consolide TODAS as formas de pagamento, parcelas, bandeiras/titulares, financiamentos ou PIX encontrados nos comprovantes.
4. Se um campo não existir, retorne string vazia "" (ou 0 para totalCents), nunca invente dados.

Retorne ESTRITAMENTE um JSON válido com esta estrutura (sem markdown):
{
  "payers": [
    {
      "personType": "pf ou pj",
      "name": "<Nome completo (PF) ou Nome Fantasia (PJ)>",
      "legalName": "<Razão Social se PJ, ou ''>",
      "document": "<CPF (11 dígitos) ou CNPJ (14 dígitos) formatado>",
      "rg": "<RG se houver>",
      "birthDate": "<DD/MM/AAAA se houver>",
      "phone": "<Telefone/WhatsApp>",
      "email": "<E-mail>",
      "address": "<Endereço completo>",
      "cityState": "<Cidade - UF>",
      "legalRepresentativeName": "<Nome do representante legal se PJ>",
      "legalRepresentativeCpf": "<CPF do representante legal se PJ>",
      "isAlsoTraveler": false
    }
  ],
  "passengers": [
    {
      "name": "<Nome completo do viajante>",
      "document": "<CPF, RG ou Passaporte>",
      "birthDate": "<DD/MM/AAAA>",
      "boardingPoint": "<Ponto de embarque se houver>"
    }
  ],
  "package": {
    "reservationCode": "<Código/Localizador da reserva>",
    "operatorName": "<Operadora ex: FRT, Orinter, CVC>",
    "destination": "<Destino principal>",
    "departureDate": "<DD/MM/AAAA>",
    "returnDate": "<DD/MM/AAAA>",
    "items": ["<Descrição detalhada de voo, hotel, transfer ou serviço incluso>"],
    "totalCents": 0,
    "paymentMethod": "<PIX, Cartão de Crédito, Boleto, etc.>",
    "paymentConditions": "<Descrição completa da forma de pagamento e parcelas>"
  },
  "suggestedClauses": ["<Cláusulas ou observações específicas encontradas nos documentos>"]
}
Se um campo não existir, retorne string vazia "" (ou 0 para totalCents).`;

    const userPrompt =
      combinedMechanicalText.length > 0
        ? `Extraia os dados estruturados do lote abaixo:\n\n${combinedMechanicalText.slice(0, 28_000)}`
        : "Extraia os dados estruturados de todos os documentos anexados.";

    try {
      let rawParsed: Record<string, any> | null = null;
      const hasVisualOrPdfFiles = allOriginalFiles.some(
        (f) => f.mimeType.startsWith("image/") || f.mimeType === "application/pdf",
      );

      if (!hasVisualOrPdfFiles && !batch.preferVisionDirectly && combinedMechanicalText.length > 0) {
        try {
          const textRes = await executeUnifiedAiCall({
            systemPrompt,
            userPrompt,
            images: [],
            taskType: "fast_json",
            preferredProvider: "groq",
            storeId: identity.store_id || undefined,
            ownerId: identity.id,
            responseFormat: "json_object",
            expectJson: true,
            temperature: 0.1,
          });
          const parsedText =
            textRes.parsedJson ?? extractJsonFromAiText(textRes.text || textRes.content || "");
          if (parsedText && typeof parsedText === "object") {
            rawParsed = sanitizeOcrPayloadDeep(parsedText) as Record<string, any>;
          }
        } catch (textErr) {
          console.warn("[extractContractPackageFromOcrBatch] Camada texto falhou, escalando para Visão IA:", textErr);
        }
      }

      const batchLooksIncomplete =
        !rawParsed ||
        (!Array.isArray(rawParsed.payers) && !Array.isArray(rawParsed.passengers));

      if (batchLooksIncomplete && allOriginalFiles.length > 0) {
        const runBatchVision = async (payloads: Array<{ mimeType: string; base64: string }>) => {
          const aiRes = await executeUnifiedAiCall({
            systemPrompt,
            userPrompt:
              combinedMechanicalText.length > 0
                ? `Analise visualmente TODOS os documentos anexados em conjunto e valide/complemente o texto pré-extraído:\n\n${combinedMechanicalText.slice(0, 20_000)}`
                : "Extraia os dados estruturados de todos os documentos anexados.",
            images: payloads.slice(0, 12),
            taskType: "ocr",
            preferredProvider: "gemini",
            storeId: identity.store_id || undefined,
            ownerId: identity.id,
            responseFormat: "json_object",
            expectJson: true,
            temperature: 0.1,
          });
          const parsedVision =
            aiRes.parsedJson ?? extractJsonFromAiText(aiRes.text || aiRes.content || "");
          return parsedVision && typeof parsedVision === "object"
            ? (sanitizeOcrPayloadDeep(parsedVision) as Record<string, any>)
            : null;
        };

        let visionParsed: Record<string, any> | null = null;
        try {
          visionParsed = await runBatchVision(allOriginalFiles);
        } catch (primaryErr) {
          if (batch.fallbackImagePages.length > 0) {
            visionParsed = await runBatchVision(batch.fallbackImagePages);
          } else {
            throw primaryErr;
          }
        }
        if (visionParsed) {
          rawParsed = mergeHybridOcrPayloads(rawParsed, visionParsed);
        }
      }

      const sanitized = sanitizeAiExtractionPayload((rawParsed && typeof rawParsed === "object" ? rawParsed : {}) as any);

      const isExcludedEntity = (name?: string, doc?: string) => {
        const cleanDoc = String(doc || "").replace(/\D+/g, "");
        if (excludedCnpj && cleanDoc && cleanDoc === excludedCnpj) return true;
        const cleanName = String(name || "").trim().toLowerCase();
        if (excludedName && cleanName && cleanName.includes(excludedName.toLowerCase())) return true;
        return false;
      };

      const rawPayers: OcrBatchPayerItem[] = (Array.isArray(sanitized.payers) ? sanitized.payers : [])
        .filter((p: any) => (p?.name || p?.legalName) && !isExcludedEntity(p.name || p.legalName, p.document))
        .map((p: any) => ({
          personType: p.personType === "pj" ? "pj" : "pf",
          name: String(p.name || p.legalName || ""),
          legalName: String(p.legalName || ""),
          document: String(p.document || ""),
          rg: String(p.rg || ""),
          birthDate: String(p.birthDate || ""),
          phone: String(p.phone || ""),
          email: String(p.email || ""),
          address: String(p.address || ""),
          cityState: String(p.cityState || ""),
          legalRepresentativeName: String(p.legalRepresentativeName || ""),
          legalRepresentativeCpf: String(p.legalRepresentativeCpf || ""),
          isAlsoTraveler: Boolean(p.isAlsoTraveler),
        }));

      const rawPassengers: OcrBatchPassengerItem[] = (Array.isArray(sanitized.passengers) ? sanitized.passengers : [])
        .filter((p: any) => p?.name && !isExcludedEntity(p.name, p.document))
        .map((p: any) => ({
          name: String(p.name || ""),
          document: String(p.document || ""),
          birthDate: String(p.birthDate || ""),
          boardingPoint: String(p.boardingPoint || ""),
        }));

      const { reconcileContractBatchParties } = await import("@/lib/travel/voucher-parties-reconciler");
      const { fetchTenantCrmMatchesForParties } = await import("./voucher-parties-crm-enrichment.server");
      const crmMatches = await fetchTenantCrmMatchesForParties({
        supabase,
        storeId: identity.store_id,
        names: [...rawPayers.map((p) => p.name), ...rawPassengers.map((p) => p.name)],
        documents: [...rawPayers.map((p) => p.document), ...rawPassengers.map((p) => p.document)],
      });
      const { payers, passengers } = reconcileContractBatchParties({
        payers: rawPayers,
        passengers: rawPassengers,
        rawText: combinedMechanicalText,
        crmMatches,
        excludedStore: {
          name: excludedName,
          cnpj: String(storeRow?.cnpj || ""),
          email: String(storeRow?.email || ""),
        },
      });

      const pkg = sanitized.package || {};
      return {
        payers,
        passengers,
        package: {
          reservationCode: String(pkg.reservationCode || ""),
          operatorName: String(pkg.operatorName || ""),
          destination: String(pkg.destination || ""),
          departureDate: String(pkg.departureDate || ""),
          returnDate: String(pkg.returnDate || ""),
          items: Array.isArray(pkg.items) ? pkg.items.map(String).filter(Boolean) : [],
          totalCents: Math.max(0, Math.round(Number(pkg.totalCents || 0))),
          paymentMethod: String(pkg.paymentMethod || ""),
          paymentConditions: String(pkg.paymentConditions || ""),
        },
        suggestedClauses: Array.isArray(sanitized.suggestedClauses)
          ? sanitized.suggestedClauses.map(String).filter(Boolean)
          : [],
        storeExcluded: {
          name: excludedName,
          cnpj: String(storeRow?.cnpj || ""),
        },
      };
    } catch (err: any) {
      throw new Error(
        `Falha na leitura OCR em lote: ${err?.message || "provedor de visão indisponível"}.`,
      );
    }
  });

export const extractContractDocumentMarkdown = createServerFn({ method: "POST" })
  .validator(
    z.object({
      base64: z.string().max(22_000_000, "Documento excede o limite de 16 MB."),
      mimeType: z.string().trim().max(120).default("application/pdf"),
      fileName: z.string().trim().max(255).optional(),
    }),
  )
  .handler(async ({ data: input }): Promise<{ markdown: string; pageCount: number; method: string }> => {
    const identity = await requireStaff();
    enforceRateLimit(`${identity.store_id}:${identity.id}`, "ai_generation");

    const { prepareHybridDocument } = await import("./hybrid-document-ocr.server");
    const prepared = await prepareHybridDocument(
      {
        base64: input.base64,
        mimeType: input.mimeType,
        fileName: input.fileName,
      },
      { minCharsSinglePage: 40 },
    );

    if (prepared.hasReliableMechanicalText) {
      return {
        markdown: prepared.mechanicalText.trim(),
        pageCount: prepared.mechanical?.pageCount || 1,
        method: prepared.mechanical?.method || "mechanical",
      };
    }

    const runMarkdownVision = async (payloads: Array<{ mimeType: string; base64: string }>) =>
      executeUnifiedAiCall({
        systemPrompt:
          "Você é um transcritor jurídico de alta precisão. Converta integralmente o contrato/documento anexado para Markdown limpo preservando títulos, cláusulas numeradas, tabelas, datas, valores e qualificação das partes. Nunca invente cláusulas ausentes.",
        userPrompt: `Transcreva integralmente o documento "${input.fileName || "contrato"}" em Markdown estruturado.`,
        images: payloads,
        taskType: "ocr",
        feature: "contract_document_markdown_ocr",
        preferredProvider: "gemini",
        storeId: identity.store_id || undefined,
        ownerId: identity.id,
        temperature: 0.1,
        maxTokens: 8192,
      });

    let aiRes: Awaited<ReturnType<typeof executeUnifiedAiCall>>;
    try {
      aiRes = await runMarkdownVision(prepared.primaryVisionPayloads);
    } catch (primaryErr) {
      if (prepared.fallbackImagePages.length > 0) {
        aiRes = await runMarkdownVision(prepared.fallbackImagePages.slice(0, 8));
      } else {
        throw primaryErr;
      }
    }

    const markdown = (aiRes.text || aiRes.content || "").trim();
    if (!markdown) {
      throw new Error("Não foi possível extrair texto legível deste documento contratual.");
    }

    return {
      markdown,
      pageCount: prepared.mechanical?.pageCount || 1,
      method: `ocr_${aiRes.provider}`,
    };
  });

// ─── Assinatura do Envelope & Registro de Telemetria Forense ─────────────────

interface ContractCompletionResult {
  contractStatus: string;
  allRequiredSignaturesSigned: boolean;
  completed: boolean;
}

function jsonObject(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

async function promoteContractAfterSignatures(
  supabase: ReturnType<typeof getServerClient>,
  contractVersionId: string,
): Promise<ContractCompletionResult> {
  const { data, error } = await supabase.rpc("promote_contract_after_signatures", {
    p_contract_version_id: contractVersionId,
  });
  if (error) throw new Error("Não foi possível confirmar a conclusão das assinaturas.");

  const result = jsonObject(data);
  if (!result || typeof result.contract_status !== "string") {
    throw new Error("A resposta de conclusão do contrato é inválida.");
  }
  return {
    contractStatus: result.contract_status,
    allRequiredSignaturesSigned: result.all_required_signatures_signed === true,
    completed: result.completed === true,
  };
}

async function finalizeContractSignature(
  supabase: ReturnType<typeof getServerClient>,
  args: {
    envelopeId: string;
    signatureDigest: string;
    evidencePayload: Json;
    govBrLevel?: string | null;
  },
) {
  const { data, error } = await supabase.rpc("finalize_contract_signature", {
    p_envelope_id: args.envelopeId,
    p_signature_digest: args.signatureDigest,
    p_evidence_payload: args.evidencePayload,
    p_gov_br_level: args.govBrLevel ?? null,
  });
  if (error) throw new Error("Não foi possível confirmar a assinatura e a evidência.");

  const result = jsonObject(data);
  if (
    !result ||
    result.envelope_status !== "signed" ||
    typeof result.signed_at !== "string" ||
    typeof result.contract_status !== "string" ||
    result.signature_digest !== args.signatureDigest ||
    typeof result.evidence_id !== "string"
  ) {
    throw new Error("A transação não confirmou a assinatura e a conclusão do contrato.");
  }
  return {
    signedAt: result.signed_at,
    evidenceId: result.evidence_id,
    contractStatus: result.contract_status,
    allRequiredSignaturesSigned: result.all_required_signatures_signed === true,
    completed: result.completed === true,
  };
}

export const requestContractEnvelopeOtp = createServerFn({ method: "POST" })
  .validator(
    z.object({
      signingToken: z.string().trim().min(16).max(240),
    }),
  )
  .handler(async ({ data: { signingToken } }) => {
    const supabase = getServerClient();
    const { data: envelope, error: envErr } = await supabase
      .from("signature_envelopes")
      .select("id, status, expires_at, signer_name, signer_email, signer_phone, contract_version:contract_version_id(contract:contract_id(store_id, title))")
      .eq("signing_token", signingToken)
      .maybeSingle();

    if (envErr || !envelope) {
      throw new Error("Envelope de assinatura inválido ou não encontrado.");
    }
    if (envelope.status === "signed") {
      throw new Error("Este documento já foi assinado.");
    }
    if (envelope.expires_at && new Date(envelope.expires_at).getTime() <= Date.now()) {
      throw new Error("O link de assinatura expirou.");
    }

    const { createHash, randomInt } = await import("node:crypto");
    const otpCode = String(randomInt(100000, 999999));
    const otpHash = createHash("sha256").update(`${envelope.id}:${otpCode}`).digest("hex");
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    const phoneDigits = String((envelope as any).signer_phone || "").replace(/\D/g, "");
    const storeId = (envelope.contract_version as any)?.contract?.store_id as string | undefined;
    const contractTitle = (envelope.contract_version as any)?.contract?.title || "Contrato Digital";
    let deliveryChannel: "whatsapp" | "email" | "unavailable" = "unavailable";
    let maskedTarget = envelope.signer_email || "";

    if (phoneDigits.length >= 10 && storeId) {
      const { data: waInstance } = await supabase
        .from("whatsapp_channel_instances")
        .select("id, provider")
        .eq("store_id", storeId)
        .eq("is_active", true)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (waInstance?.id) {
        const { error: outboxErr } = await supabase.from("whatsapp_outbox").upsert(
          {
            store_id: storeId,
            channel_instance_id: waInstance.id,
            provider: waInstance.provider || "evolution_api",
            idempotency_key: `signflow-otp:${envelope.id}:${Math.floor(Date.now() / 60000)}`,
            recipient_phone: phoneDigits,
            message_type: "text",
            payload: {
              text: `Waesy SignFlow — Seu código de verificação para assinar "${contractTitle}" é: *${otpCode}* (válido por 15 minutos). Não compartilhe este código.`,
              envelope_id: envelope.id,
            },
            status: "pending",
          },
          { onConflict: "store_id,idempotency_key" },
        );
        if (!outboxErr) {
          deliveryChannel = "whatsapp";
          maskedTarget = `****${phoneDigits.slice(-4)}`;
        }
      }
    }

    if (deliveryChannel === "unavailable") {
      return {
        sent: false,
        channel: "unavailable" as const,
        message: "Nenhum canal OTP ativo (WhatsApp da agência) disponível no momento. A assinatura prosseguirá com consentimento eletrônico auditado.",
      };
    }

    const { error: updErr } = await supabase
      .from("signature_envelopes")
      .update({
        otp_code_hash: otpHash,
        otp_expires_at: expiresAt,
        otp_attempts: 0,
        otp_sent_to: maskedTarget,
      })
      .eq("id", envelope.id);

    if (updErr) {
      throw new Error("Não foi possível registrar o código de verificação.");
    }

    return {
      sent: true,
      channel: deliveryChannel,
      target: maskedTarget,
      expiresAt,
      message: `Código de 6 dígitos enviado via WhatsApp para ${maskedTarget}.`,
    };
  });

export const uploadPublicSigningEvidenceMedia = createServerFn({ method: "POST" })
  .validator(
    z.object({
      signingToken: z.string().trim().min(16).max(240),
      base64Data: z.string().max(16_000_000, "Mídia biométrica excede o limite de 12 MB."),
      mimeType: z.string().trim().max(120).default("video/webm"),
      fileName: z.string().trim().max(180).default("liveness-proof.webm"),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const { data: envelope, error: envErr } = await supabase
      .from("signature_envelopes")
      .select("id, expires_at")
      .eq("signing_token", input.signingToken)
      .single();

    if (envErr || !envelope) {
      throw new Error("Token de assinatura inválido para envio de evidência.");
    }
    if (envelope.expires_at && new Date(envelope.expires_at).getTime() <= Date.now()) {
      throw new Error("O link de assinatura expirou.");
    }

    const cleanB64 = input.base64Data.includes(",")
      ? input.base64Data.split(",", 2)[1].trim()
      : input.base64Data.trim();
    const buffer = Buffer.from(cleanB64, "base64");
    if (!buffer.length) {
      throw new Error("Arquivo de evidência biométrica vazio.");
    }

    const { createHash, randomUUID } = await import("node:crypto");
    const sha256 = createHash("sha256").update(buffer).digest("hex");
    const safeExt = input.mimeType.includes("mp4")
      ? "mp4"
      : input.mimeType.includes("webm")
        ? "webm"
        : input.mimeType.includes("png")
          ? "png"
          : "jpg";
    const storagePath = `signing-evidence/${envelope.id}/${Date.now()}-${randomUUID().slice(0, 8)}.${safeExt}`;

    const { error: upErr } = await supabase.storage
      .from("legal-documents")
      .upload(storagePath, buffer, {
        contentType: input.mimeType,
        upsert: false,
      });

    if (upErr) {
      throw new Error(`Falha ao selar mídia biométrica no cofre: ${upErr.message}`);
    }

    const { data: signed } = await supabase.storage
      .from("legal-documents")
      .createSignedUrl(storagePath, 60 * 60 * 24 * 365 * 5);

    return {
      path: storagePath,
      url: signed?.signedUrl || storagePath,
      sha256,
    };
  });

export const signContractEnvelope = createServerFn({ method: "POST" })
  .validator(
    z.object({
      signingToken: z.string().trim().min(16).max(240),
      consent: z.boolean(),
      otpCode: z.string().trim().max(12).optional(),
      signatureImageBase64: z.string().max(2_000_000).optional(),
      ipAddress: z.string().max(80).optional(),
      userAgent: z.string().max(500).optional(),
      screenResolution: z.string().max(80).optional(),
      timezone: z.string().optional(),
      geoLatitude: z.number().finite().gte(-90).lte(90).optional(),
      geoLongitude: z.number().finite().gte(-180).lte(180).optional(),
      geoAccuracyMeters: z.number().finite().gte(0).max(100_000).optional(),
      geoCity: z.string().max(120).optional(),
      geoState: z.string().max(80).optional(),
      faceImageUrl: z.string().max(2000).optional(),
      facialBiometricsHash: z.string().optional(),
      livenessVideoUrl: z.string().max(2000).optional(),
      livenessVideoHash: z.string().max(128).optional(),
      clientTimestampIso: z.string().max(64).optional(),
      devicePlatform: z.string().max(120).optional(),
      deviceLanguage: z.string().max(40).optional(),
      confirmedSignerName: z.string().trim().max(180).optional(),
      confirmedSignerCpf: z.string().trim().max(32).optional(),
      confirmedSignerPhone: z.string().trim().max(40).optional(),
      confirmedSignerEmail: z.string().trim().max(180).optional(),
      confirmedSignerBirthDate: z.string().trim().max(32).optional(),
      confirmedSignerAddress: z.string().trim().max(300).optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    if (!input.consent) throw new Error("Consentimento é obrigatório para assinar.");

    const supabase = getServerClient();

    // Fetch envelope by unique token
    const { data: envelope, error: envErr } = await supabase
      .from("signature_envelopes")
      .select("*, contract_version:contract_version_id(*)")
      .eq("signing_token", input.signingToken)
      .single();

    if (envErr || !envelope) throw new Error("Link de assinatura inválido ou expirado.");

    if (envelope.expires_at && new Date(envelope.expires_at).getTime() <= Date.now()) {
      throw new Error("O link de assinatura expirou.");
    }

    if (envelope.require_facial_biometrics && !input.facialBiometricsHash && !input.faceImageUrl) {
      throw new Error("Este envelope exige validação biométrica facial antes de assinar.");
    }

    let otpVerified = false;
    const storedOtpHash = (envelope as any).otp_code_hash as string | null | undefined;
    const storedOtpExpires = (envelope as any).otp_expires_at as string | null | undefined;
    const storedOtpAttempts = Number((envelope as any).otp_attempts || 0);
    if (storedOtpHash) {
      if (storedOtpAttempts >= 5) {
        throw new Error("Limite de tentativas do código OTP atingido. Solicite um novo código.");
      }
      if (!storedOtpExpires || new Date(storedOtpExpires).getTime() <= Date.now()) {
        throw new Error("O código OTP expirou. Solicite um novo código de verificação.");
      }
      const cleanOtp = String(input.otpCode || "").replace(/\D/g, "");
      if (cleanOtp.length !== 6) {
        throw new Error("Informe o código OTP de 6 dígitos enviado para o seu canal de contato.");
      }
      const { createHash } = await import("node:crypto");
      const { timingSafeCompare } = await import("@/lib/crypto-vault.server");
      const providedHash = createHash("sha256").update(`${envelope.id}:${cleanOtp}`).digest("hex");
      if (!timingSafeCompare(providedHash, storedOtpHash)) {
        await supabase
          .from("signature_envelopes")
          .update({ otp_attempts: storedOtpAttempts + 1 })
          .eq("id", envelope.id);
        throw new Error("Código OTP incorreto. Verifique a mensagem recebida e tente novamente.");
      }
      otpVerified = true;
      await supabase
        .from("signature_envelopes")
        .update({ otp_verified_at: new Date().toISOString() })
        .eq("id", envelope.id);
    }

    const identity = await getIdentity();

    if (envelope.status === "signed") {
      const { data: evidence, error: evidenceError } = await supabase
        .from("signature_evidence")
        .select("id, signature_digest, consent_given")
        .eq("envelope_id", envelope.id)
        .eq("consent_given", true)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (evidenceError || !evidence) {
        throw new Error(
          "O envelope está assinado, mas a evidência persistida não pôde ser confirmada.",
        );
      }
      if (!evidence.id || !evidence.signature_digest || !envelope.signed_at) {
        throw new Error("O envelope assinado não possui evidência completa de consentimento.");
      }
      const completion = await promoteContractAfterSignatures(supabase, envelope.contract_version_id);
      return {
        success: true,
        signatureDigest: evidence.signature_digest,
        signedAt: envelope.signed_at,
        message: "A assinatura deste envelope já estava registada.",
        ...completion,
      };
    }

    const { randomUUID } = await import("node:crypto");
    const digest = `SIG-${envelope.id}-${Date.now()}-${randomUUID().replace(/-/g, "").slice(0, 10)}`;
    const honestAuthMethod = otpVerified
      ? input.livenessVideoHash || input.facialBiometricsHash
        ? "biometric_3d_otp"
        : "whatsapp_otp"
      : input.livenessVideoHash
        ? "facial_3d_video"
        : input.facialBiometricsHash
          ? "facial_biometrics"
          : "electronic_consent";

    // Atualiza dados confirmados pelo signatário no formulário pré-assinatura, se informados
    if (
      input.confirmedSignerName ||
      input.confirmedSignerCpf ||
      input.confirmedSignerPhone ||
      input.confirmedSignerEmail
    ) {
      await supabase
        .from("signature_envelopes")
        .update({
          ...(input.confirmedSignerName ? { signer_name: input.confirmedSignerName } : {}),
          ...(input.confirmedSignerCpf ? { signer_cpf: input.confirmedSignerCpf } : {}),
          ...(input.confirmedSignerPhone ? { signer_phone: input.confirmedSignerPhone } : {}),
          ...(input.confirmedSignerEmail ? { signer_email: input.confirmedSignerEmail } : {}),
        })
        .eq("id", envelope.id);
    }

    const evidencePayload: Json = {
      ip_address: input.ipAddress || "127.0.0.1",
      user_agent: input.userAgent || "Browser",
      screen_resolution: input.screenResolution || null,
      timezone: input.timezone || "America/Sao_Paulo",
      geo_latitude: input.geoLatitude ?? null,
      geo_longitude: input.geoLongitude ?? null,
      geo_city: input.geoCity || null,
      geo_state: input.geoState || null,
      auth_method: honestAuthMethod,
      consent_given: true,
      signature_digest: digest,
      facial_biometrics_hash: input.facialBiometricsHash || null,
      evidence_manifest: {
        signer_name: input.confirmedSignerName || envelope.signer_name,
        signer_email: input.confirmedSignerEmail || envelope.signer_email,
        signer_phone: input.confirmedSignerPhone || envelope.signer_phone,
        signer_cpf: input.confirmedSignerCpf || envelope.signer_cpf,
        signer_birth_date: input.confirmedSignerBirthDate || null,
        signer_address: input.confirmedSignerAddress || null,
        otp_verified: otpVerified,
        document_hash: (envelope.contract_version as any)?.hash_sha256,
        signature_image: input.signatureImageBase64 || null,
        face_image: input.faceImageUrl || null,
        liveness_video_url: input.livenessVideoUrl || null,
        liveness_video_hash: input.livenessVideoHash || null,
        geo_accuracy_meters: input.geoAccuracyMeters ?? null,
        client_timestamp_iso: input.clientTimestampIso || null,
        device_platform: input.devicePlatform || null,
        device_language: input.deviceLanguage || null,
      },
    };

    try {
      const finalized = await finalizeContractSignature(supabase, {
        envelopeId: envelope.id,
        signatureDigest: digest,
        evidencePayload,
      });

      const cv = envelope.contract_version as { contract_id?: string } | null;
      if (cv?.contract_id) {
        const { data: cMeta } = await supabase
          .from("contracts")
          .select("id, store_id")
          .eq("id", cv.contract_id)
          .maybeSingle();
        if (cMeta?.store_id) {
          await recordContractAuditEvent(supabase, {
            contractId: cMeta.id,
            storeId: cMeta.store_id,
            action: "SIGNED",
            actorProfile: identity?.id || envelope.signer_profile_id || null,
            payloadHash: digest,
            ipAddress: input.ipAddress || null,
            userAgent: input.userAgent || null,
            metadata: {
              envelope_id: envelope.id,
              signer_name: envelope.signer_name,
              signer_role: envelope.signer_role,
              contract_status: finalized.contractStatus,
            },
          });
        }
      }

      return { success: true, signatureDigest: digest, ...finalized };
    } catch {
      const { data: latestEnvelope, error: stateError } = await supabase
        .from("signature_envelopes")
        .select("status, signed_at")
        .eq("id", envelope.id)
        .maybeSingle();

      if (stateError) {
        throw new Error("Não foi possível confirmar o estado da assinatura.");
      }
      if (latestEnvelope?.status === "signed" && latestEnvelope.signed_at) {
        const { data: evidence, error: evidenceError } = await supabase
          .from("signature_evidence")
          .select("id, signature_digest, consent_given")
          .eq("envelope_id", envelope.id)
          .eq("signature_digest", digest)
          .eq("consent_given", true)
          .maybeSingle();
        if (evidenceError || !evidence) {
          throw new Error(
            "A evidência desta tentativa não foi confirmada; a assinatura não foi atribuída a este pedido.",
          );
        }
        const completion = await promoteContractAfterSignatures(supabase, envelope.contract_version_id);
        return {
          success: true,
          signedAt: latestEnvelope.signed_at,
          signatureDigest: evidence.signature_digest,
          message: "A assinatura foi confirmada após uma resposta ambígua.",
          ...completion,
        };
      }

      throw new Error("A assinatura não foi confirmada; o envelope continua pendente.");
    }
  });

// ─── Verificação Pública Universal (Código ou Hash SHA-256) ──────────────────

export const verifyDocumentPublic = createServerFn({ method: "GET" })
  .validator(z.string())
  .handler(async ({ data: codeOrHash }) => {
    const supabase = getServerClient();

    // Tenta por verification_code ou por hash_sha256
    let query = supabase.from("contracts").select(`
      id, title, category, status, verification_code, created_at, is_settled, discharge_hash_sha256, discharge_issued_at,
      versions:contract_versions (
        version_number, hash_sha256, sealed_at, is_sealed, signature_fields, page_count,
        envelopes:signature_envelopes (
          signer_name,
          signer_role,
          status,
          viewed_at,
          signed_at,
          auth_level,
          color_code,
          evidence:signature_evidence (
            ip_address,
            screen_resolution,
            timezone,
            geo_latitude,
            geo_longitude,
            facial_biometrics_hash,
            evidence_manifest
          )
        )
      )
    `);

    const isHex = /^[0-9a-fA-F]{16,64}$/.test(codeOrHash);
    if (isHex && codeOrHash.length === 64) {
      // Busca pelo hash do documento
      const { data: v } = await supabase
        .from("contract_versions")
        .select("contract_id")
        .eq("hash_sha256", codeOrHash)
        .maybeSingle();

      if (v) {
        query = query.eq("id", v.contract_id);
      } else {
        throw new Error("Documento não reconhecido pelo hash informado.");
      }
    } else {
      query = query.eq("verification_code", codeOrHash);
    }

    let { data: contract, error } = await query.maybeSingle();

    if (!contract) {
      // Fallback: busca contratos turísticos na tabela canônica contracts (category='tourism')
      const { data: tourismContract } = await supabase
        .from("contracts")
        .select(
          "id, title, status, verification_code, created_at, current_version, is_settled, discharge_hash_sha256, discharge_issued_at, metadata",
        )
        .eq("category", "tourism")
        .eq("verification_code", codeOrHash)
        .maybeSingle();

      if (tourismContract) {
        const meta = (tourismContract.metadata as Record<string, any>) || {};
        const matchesCertificate = meta.certificate_serial === codeOrHash;
        const matchesHash = meta.content_hash === codeOrHash;
        const matchesToken = tourismContract.verification_code === codeOrHash;

        if (matchesCertificate || matchesHash || matchesToken) {
          return {
            isValid: true,
            title: tourismContract.title,
            category: "tourism",
            status: tourismContract.status === "signed" ? "sealed" : tourismContract.status,
            verificationCode: meta.certificate_serial || tourismContract.verification_code,
            createdAt: tourismContract.created_at,
            isSettled: Boolean(tourismContract.is_settled),
            dischargeHash: tourismContract.discharge_hash_sha256 || null,
            dischargeIssuedAt: tourismContract.discharge_issued_at || null,
            sealedVersion: {
              version_number: tourismContract.current_version || 1,
              hash_sha256: meta.content_hash || null,
              sealed_at: meta.signed_at || null,
              is_sealed: Boolean(meta.signed_at),
              envelopes: (meta.signatures as any[]) || [
                {
                  signer_name: meta.client_name || "Signatário",
                  signer_role: "party",
                  status: meta.signed_at ? "signed" : "pending",
                  signed_at: meta.signed_at || null,
                  auth_level: "advanced",
                  color_code: TOKEN_HEX.blue600,
                },
              ],
            },
          };
        }
      }

      throw new Error("Documento não encontrado ou sem registro de autenticidade.");
    }

    return {
      isValid: true,
      title: contract.title,
      category: contract.category,
      status: contract.status,
      verificationCode: contract.verification_code,
      createdAt: contract.created_at,
      sealedVersion: (contract.versions as any[])?.find((v) => v.is_sealed) || null,
      isSettled: Boolean(contract.is_settled),
      dischargeHash: contract.discharge_hash_sha256 || null,
      dischargeIssuedAt: contract.discharge_issued_at || null,
    };
  });

// ─── Listagem de Contratos do Usuário / Loja ─────────────────────────────────

export const listContracts = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getIdentity();
  if (!identity?.id) throw new Error("Não autenticado");

  const resolvedStoreId = (await resolveTenantStoreId().catch(() => null)) || identity.store_id || null;

  const hasVerifiedStoreScope =
    Boolean(resolvedStoreId) &&
    (Boolean((identity as any).isPlatformAdmin) ||
      identity.role === "platform_admin" ||
      identity.role === "master" ||
      (identity.role !== "customer" &&
        (!Array.isArray((identity as any).memberships) ||
          (identity as any).memberships.some((m: any) => m.store_id === resolvedStoreId))));

  const accessFilter = hasVerifiedStoreScope
    ? `store_id.eq.${resolvedStoreId},and(store_id.is.null,metadata->>store_id.eq.${resolvedStoreId})`
    : `and(store_id.is.null,creator_id.eq.${identity.id})`;

  const { data, error } = await supabase
    .from("contracts")
    .select(
      `
      id, title, category, status, folder_id, store_id, current_version, cancelled_at, void_reason, is_settled, created_at, updated_at, verification_code, dispatch_settings,
      folder:folder_id (id, name),
      creator:creator_id (id, full_name),
      deal:deal_id (id, status, proposed_price_cents),
      versions:contract_versions (
        id, version_number, is_sealed, sealed_at, page_count, source_file_name,
        envelopes:signature_envelopes (
          id, signer_name, signer_email, signer_phone, signer_role, status, viewed_at, signed_at, signing_token, last_reminder_at, reminder_count, dispatch_channel, signing_order_index, signer_profile_id
        )
      )
    `,
    )
    .or(accessFilter)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[contracts] listContracts error:", error);
    throw new Error("Erro ao listar contratos.");
  }

  return data || [];
});

// ─── Busca Detalhada do Contrato com Versões & Envelopes ──────────────────────

export const getContractById = createServerFn({ method: "GET" })
  .validator(z.string().uuid())
  .handler(async ({ data: contractId }) => {
    const supabase = getServerClient();
    const identity = await getIdentity();
    if (!identity?.id) throw new Error("Não autenticado");

    const hasVerifiedStoreScope =
      Boolean(identity.store_id) &&
      (Boolean((identity as any).isPlatformAdmin) ||
        identity.role === "platform_admin" ||
        identity.role === "master" ||
        (identity.role !== "customer" &&
          (!Array.isArray((identity as any).memberships) ||
            (identity as any).memberships.some((m: any) => m.store_id === identity.store_id))));

    const accessFilter = hasVerifiedStoreScope
      ? `store_id.eq.${identity.store_id},and(store_id.is.null,metadata->>store_id.eq.${identity.store_id})`
      : `and(store_id.is.null,creator_id.eq.${identity.id})`;

    const { data: contract } = await supabase
      .from("contracts")
      .select(
        `
        *,
        folder:folder_id (id, name),
        creator:creator_id (id, full_name, avatar_url),
        deal:deal_id (*),
        versions:contract_versions (
          *,
          envelopes:signature_envelopes (
            *,
            evidence:signature_evidence (*)
          )
        )
      `,
      )
      .eq("id", contractId)
      .or(accessFilter)
      .maybeSingle();

    if (contract) {
      const [{ data: auditChain }, hydratedVersions] = await Promise.all([
        supabase
          .from("contract_audit_chain")
          .select("id, action, actor_profile, payload_hash, metadata, created_at, ip_address")
          .eq("contract_id", contract.id)
          .order("created_at", { ascending: true }),
        Promise.all(
          ((contract.versions as any[]) || []).map(async (version) => ({
            ...version,
            sourceFileSignedUrl: version.source_file_url
              ? await resolveLegalDocumentSignedUrl(supabase, version.source_file_url)
              : null,
          })),
        ),
      ]);

      return {
        ...contract,
        versions: hydratedVersions,
        auditChain: auditChain || [],
      };
    }

    // Fallback e auto-reconciliação: caso o contrato tenha sido gerado na tabela travel_contracts antes da unificação
    const { data: legacyTravelContract } = await supabase
      .from("travel_contracts")
      .select("*")
      .eq("id", contractId)
      .maybeSingle();

    if (
      legacyTravelContract &&
      (hasVerifiedStoreScope
        ? legacyTravelContract.store_id === identity.store_id
        : !legacyTravelContract.store_id && legacyTravelContract.created_by_profile_id === identity.id)
    ) {
      const compiledLegacy = compileContractDocument({
        title: legacyTravelContract.contract_title || "Contrato de Viagem",
        nicheHint: "tourism",
        customer: {
          name: legacyTravelContract.client_name || "Cliente",
          document: legacyTravelContract.client_document || undefined,
          email: legacyTravelContract.client_email || undefined,
          phone: legacyTravelContract.client_phone || undefined,
        },
        items: [
          {
            title: legacyTravelContract.package_summary || legacyTravelContract.destination || "Pacote Turístico",
            unit: "pacote",
            quantity: 1,
            unitPriceCents: Number(legacyTravelContract.total_value_cents || 0),
            totalPriceCents: Number(legacyTravelContract.total_value_cents || 0),
          },
        ],
        passengers: Array.isArray(legacyTravelContract.passengers)
          ? legacyTravelContract.passengers.map((p: any) => ({
              name: String(p?.name || p?.full_name || "Passageiro"),
              document: p?.document || p?.cpf || undefined,
            }))
          : [],
        summaryText: legacyTravelContract.package_summary || undefined,
        totalValueCents: Number(legacyTravelContract.total_value_cents || 0),
        paymentConditions: legacyTravelContract.payment_conditions || "À vista",
        travelStartDate: legacyTravelContract.travel_start_date || null,
        travelEndDate: legacyTravelContract.travel_end_date || null,
        destination: legacyTravelContract.destination || undefined,
      });
      const clauses = compiledLegacy.clauses;
      const contentMarkdown = compiledLegacy.contentMarkdown;
      const hashBuffer = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(contentMarkdown),
      );
      const versionHashHex = Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");

      await supabase.from("contracts").upsert({
        id: legacyTravelContract.id,
        creator_id: legacyTravelContract.created_by_profile_id || identity.id,
        store_id: legacyTravelContract.store_id,
        lead_id: legacyTravelContract.lead_id || null,
        customer_id: legacyTravelContract.customer_id || null,
        title: legacyTravelContract.contract_title || "Contrato de Viagem",
        category: "tourism",
        status: legacyTravelContract.status === "signed" ? "signed" : "signing",
        current_version: 1,
        verification_code: legacyTravelContract.public_token,
        metadata: {
          store_id: legacyTravelContract.store_id,
          lead_id: legacyTravelContract.lead_id,
          customer_id: legacyTravelContract.customer_id,
          client_name: legacyTravelContract.client_name,
          client_document: legacyTravelContract.client_document,
          client_email: legacyTravelContract.client_email,
          client_phone: legacyTravelContract.client_phone,
          destination: legacyTravelContract.destination,
          travel_start_date: legacyTravelContract.travel_start_date,
          travel_end_date: legacyTravelContract.travel_end_date,
          package_summary: compiledLegacy.summaryText,
          total_value_cents: legacyTravelContract.total_value_cents,
          payment_conditions: legacyTravelContract.payment_conditions,
          passengers: legacyTravelContract.passengers || [],
        },
      });

      const { data: syncedVersion } = await supabase
        .from("contract_versions")
        .insert({
          contract_id: legacyTravelContract.id,
          version_number: 1,
          title: legacyTravelContract.contract_title || "Contrato de Viagem",
          content_markdown: contentMarkdown,
          clauses,
          variables: compiledLegacy.variablesApplied,
          hash_sha256: versionHashHex,
          is_sealed: legacyTravelContract.status === "signed",
        })
        .select("id")
        .maybeSingle();

      if (syncedVersion?.id) {
        await supabase.from("signature_envelopes").insert({
          contract_version_id: syncedVersion.id,
          signer_name: legacyTravelContract.client_name || "Cliente",
          signer_email: legacyTravelContract.client_email || "cliente@waesy.com",
          signer_phone: legacyTravelContract.client_phone || null,
          signer_cpf: legacyTravelContract.client_document || null,
          dispatch_channel: legacyTravelContract.client_phone ? "whatsapp" : "email",
          status: legacyTravelContract.status === "signed" ? "signed" : "pending",
        });
      }

      const { data: provisioned } = await supabase
        .from("contracts")
        .select(
          `
          *,
          creator:creator_id (id, full_name, avatar_url),
          deal:deal_id (*),
          versions:contract_versions (
            *,
            envelopes:signature_envelopes (*)
          )
        `,
        )
        .eq("id", contractId)
        .maybeSingle();

      if (provisioned) return provisioned;
    }

    throw new Error("Contrato não encontrado ou acesso negado.");
  });

// ─── Busca de Envelope Individual por Token de Assinatura ────────────────────

export const getEnvelopeByToken = createServerFn({ method: "GET" })
  .validator(z.string().trim().min(16).max(240))
  .handler(async ({ data: token }) => {
    const supabase = getServerClient();
    const { data: envelope, error } = await supabase
      .from("signature_envelopes")
      .select(
        `
        id, signing_token, status, signed_at, signer_name, signer_email, signer_phone, signer_role,
        viewed_at, signing_order_index,
        contract_version:contract_version_id (
          id, version_number, title, content_markdown, hash_sha256, sealed_at, signature_fields, page_count,
          source_file_url, source_file_name, source_file_mime,
          contract:contract_id (id, title, category, verification_code)
        )
        `,
      )
      .eq("signing_token", token)
      .maybeSingle();

    if (error || !envelope) {
      return null;
    }

    const viewTransition = resolveViewedStatusTransition(envelope.status, envelope.viewed_at);
    let currentViewedAt = envelope.viewed_at;
    let currentStatus = envelope.status;

    if (viewTransition.shouldMarkViewed) {
      const nowIso = new Date().toISOString();
      const { data: stamped } = await supabase
        .from("signature_envelopes")
        .update({
          viewed_at: currentViewedAt || nowIso,
          status: viewTransition.nextStatus,
        })
        .eq("id", envelope.id)
        .select("viewed_at, status")
        .maybeSingle();

      if (stamped) {
        currentViewedAt = stamped.viewed_at;
        currentStatus = stamped.status;
      }

      const cvMeta = envelope.contract_version as { contract?: { id?: string } | null } | null;
      if (cvMeta?.contract?.id && !envelope.viewed_at) {
        const { data: cStore } = await supabase
          .from("contracts")
          .select("id, store_id")
          .eq("id", cvMeta.contract.id)
          .maybeSingle();
        if (cStore?.store_id) {
          await recordContractAuditEvent(supabase, {
            contractId: cStore.id,
            storeId: cStore.store_id,
            action: "VIEWED",
            payloadHash: envelope.id,
            metadata: {
              envelope_id: envelope.id,
              signer_name: envelope.signer_name,
            },
          });
        }
      }
    }

    const cv = envelope.contract_version as Record<string, any> | null;
    const sourceFileSignedUrl = cv?.source_file_url
      ? await resolveLegalDocumentSignedUrl(supabase, cv.source_file_url)
      : null;

    return {
      ...envelope,
      status: currentStatus,
      viewed_at: currentViewedAt,
      contract_version: cv
        ? {
            ...cv,
            sourceFileSignedUrl,
          }
        : cv,
    };
  });

// ─── Reconciliação Automática de Contratos por CPF / E-mail ──────────────────

export const reconcileUserContractsByCpf = createServerFn({ method: "POST" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getIdentity();
  if (!identity?.id) return { reconciledCount: 0 };

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, cpf")
    .eq("id", identity.id)
    .maybeSingle();

  if (!profile) return { reconciledCount: 0 };

  let updatedCount = 0;
  if (profile.cpf) {
    const { data: byCpf } = await supabase
      .from("signature_envelopes")
      .update({ signer_profile_id: identity.id })
      .eq("signer_cpf", profile.cpf)
      .is("signer_profile_id", null)
      .select("id");
    updatedCount += byCpf?.length || 0;
  }

  const profileEmail = (identity as any)?.email || null;
  if (profileEmail) {
    const { data: byEmail } = await supabase
      .from("signature_envelopes")
      .update({ signer_profile_id: identity.id })
      .ilike("signer_email", profileEmail)
      .is("signer_profile_id", null)
      .select("id");
    updatedCount += byEmail?.length || 0;
  }

  return { reconciledCount: updatedCount };
});

// ─── Listagem do Cofre Pessoal de Contratos do Usuário ────────────────────────

export interface UserContractVaultItemDTO {
  envelopeId: string;
  contractId: string;
  title: string;
  category: string;
  status: "pending" | "signed" | "expired" | "rejected";
  signingToken: string;
  signedAt: string | null;
  verificationCode: string;
  hashSha256: string | null;
  storeName: string | null;
  isSettled: boolean;
  govBrVerified: boolean;
  createdAt: string;
}

export const listUserEnvelopesAndContracts = createServerFn({ method: "GET" }).handler(
  async (): Promise<UserContractVaultItemDTO[]> => {
    const supabase = getServerClient();
    const identity = await getIdentity();
    if (!identity?.id) return [];

    // Executa reconciliação automática defensiva
    await reconcileUserContractsByCpf().catch((err) => {
      console.warn(
        "[contracts.functions] Falha na reconciliação automática de contratos por CPF:",
        err instanceof Error ? err.message : err,
      );
    });

    const { data: envelopes, error } = await supabase
      .from("signature_envelopes")
      .select(
        `
        id, status, signing_token, signed_at, created_at, gov_br_verified,
        contract_version:contract_version_id (
          hash_sha256,
          contract:contract_id (
            id, title, category, verification_code, is_settled,
            store:store_id (name)
          )
        )
      `,
      )
      .eq("signer_profile_id", identity.id)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("[contracts] Erro ao listar contratos do usuário:", error);
      return [];
    }

    const items: UserContractVaultItemDTO[] = (envelopes || []).map((env: any) => {
      const contract = env.contract_version?.contract;
      return {
        envelopeId: env.id,
        contractId: contract?.id || "",
        title: contract?.title || "Documento Contratual",
        category: contract?.category || "general_deal",
        status: env.status,
        signingToken: env.signing_token,
        signedAt: env.signed_at,
        verificationCode: contract?.verification_code || "",
        hashSha256: env.contract_version?.hash_sha256 || null,
        storeName: contract?.store?.name || null,
        isSettled: contract?.is_settled || false,
        govBrVerified: env.gov_br_verified || false,
        createdAt: env.created_at,
      };
    });

    // Complementar com contratos turísticos canônicos (category = 'tourism') reconciliados por CPF/e-mail/customer_id
    try {
      const { data: profile } = await supabase
        .from("profiles")
        .select("cpf, full_name")
        .eq("id", identity.id)
        .maybeSingle();

      const cleanCpf = String(profile?.cpf || "").replace(/\D/g, "");
      const cleanEmail = String((identity as any)?.email || "")
        .trim()
        .toLowerCase()
        .replace(/[,()."'\\*%]/g, "");
      const orFilters: string[] = [`customer_id.eq.${identity.id}`];
      if (cleanCpf.length >= 9) orFilters.push(`metadata->>client_document.ilike.%${cleanCpf}%`);
      if (cleanEmail && cleanEmail.includes("@")) orFilters.push(`metadata->>client_email.ilike.${cleanEmail}`);

      const { data: tourismContracts } = await supabase
        .from("contracts")
        .select("id, title, category, status, verification_code, is_settled, metadata, created_at, store:store_id(name)")
        .eq("category", "tourism")
        .or(orFilters.join(","))
        .order("created_at", { ascending: false })
        .limit(40);

      const knownContractIds = new Set(items.map((it) => it.contractId).filter(Boolean));
      for (const tc of tourismContracts || []) {
        if (!tc?.id || knownContractIds.has(tc.id)) continue;
        knownContractIds.add(tc.id);
        const meta = (tc.metadata as Record<string, any>) || {};
        const isSigned = tc.status === "completed" || tc.status === "signed";
        items.push({
          envelopeId: tc.id,
          contractId: tc.id,
          title: tc.title || "Contrato de Viagem",
          category: "tourism",
          status: isSigned ? "signed" : tc.status === "cancelled" ? "rejected" : "pending",
          signingToken: tc.verification_code || meta.public_token || tc.id,
          signedAt: meta.signed_at || null,
          verificationCode: tc.verification_code || "",
          hashSha256: meta.content_hash || null,
          storeName: (tc as any).store?.name || meta.agency_name || null,
          isSettled: Boolean(tc.is_settled),
          govBrVerified: false,
          createdAt: tc.created_at,
        });
      }
    } catch (tourismErr) {
      console.warn("[contracts] Aviso ao reconciliar contratos de turismo do usuário:", tourismErr);
    }

    return items;
  },
);

// ─── Assinatura Salva no Perfil do Usuário (1-Click Sign) ────────────────────

export const saveUserSignature = createServerFn({ method: "POST" })
  .validator(
    z.object({
      signatureImageBase64: z
        .string()
        .trim()
        .max(2_000_000)
        .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, "Assinatura inválida."),
    }),
  )
  .handler(async ({ data: { signatureImageBase64 } }) => {
    const supabase = getServerClient();
    const identity = await getIdentity();
    if (!identity?.id) throw new Error("Não autenticado");

    const { data: updatedProfile, error } = await supabase
      .from("profiles")
      .update({ saved_signature_url: signatureImageBase64 })
      .eq("id", identity.id)
      .select("id")
      .maybeSingle();
    if (error || !updatedProfile) throw new Error("Não foi possível salvar sua assinatura.");

    return { success: true };
  });

export const getUserSavedSignature = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getIdentity();
  if (!identity?.id) return { savedSignature: null };

  const { data: profile } = await supabase
    .from("profiles")
    .select("saved_signature_url, saved_initials_url")
    .eq("id", identity.id)
    .maybeSingle();

  return { savedSignature: profile?.saved_signature_url || profile?.saved_initials_url || null };
});

// ─── Verificação Pública de Ativação do Assinador GOV.BR ───────────────────────

export const getPublicGovBrSigningConfig = createServerFn({ method: "POST" })
  .validator(
    z.object({
      signingToken: z.string(),
    }),
  )
  .handler(async ({ data: { signingToken } }) => {
    const supabase = getServerClient();

    // 1. Busca o envelope e o contrato para identificar a loja emitente
    const { data: envelope, error: envErr } = await supabase
      .from("signature_envelopes")
      .select(
        `
        id, signing_token, status,
        contract_version:contract_version_id (
          contract:contract_id (id, store_id)
        )
      `,
      )
      .eq("signing_token", signingToken)
      .maybeSingle();

    if (envErr || !envelope) {
      return { isGovBrEnabled: false, authUrl: null, environment: null };
    }

    const storeId = (envelope.contract_version as any)?.contract?.store_id;

    // 2. Consulta se a loja possui credencial ativa para 'govbr_signature'
    let credential: { token_payload: any; is_active: boolean } | null = null;
    if (storeId) {
      const { data: storeCred } = await supabase
        .from("integration_credentials")
        .select("token_payload, is_active")
        .eq("store_id", storeId)
        .eq("provider", "govbr_signature")
        .maybeSingle();

      if (storeCred && storeCred.is_active) {
        credential = storeCred;
      }
    }

    // 3. Fallback de nível de plataforma (Admin Master) caso a loja não tenha chave própria
    if (!credential) {
      const { data: masterCred } = await supabase
        .from("integration_credentials")
        .select("token_payload, is_active")
        .is("store_id", null)
        .eq("provider", "govbr_signature")
        .maybeSingle();

      if (masterCred && masterCred.is_active) {
        credential = masterCred;
      }
    }

    // Se não estiver configurado ou inativo: NUNCA exibe o botão simulado (Regra Anti-Mock)
    if (!credential || !credential.is_active || !credential.token_payload) {
      return { isGovBrEnabled: false, authUrl: null, environment: null };
    }

    const payload = credential.token_payload as Record<string, string>;
    const clientId = payload.client_id || payload.clientId;
    if (!clientId || clientId.trim() === "") {
      return { isGovBrEnabled: false, authUrl: null, environment: null };
    }

    const env = (payload.environment || "production").toLowerCase().trim();
    const ssoBase =
      env === "staging" ? "https://sso.staging.acesso.gov.br" : "https://sso.acesso.gov.br";

    const callbackUrl =
      payload.redirect_uri || payload.redirectUri || "https://waesy.com/api/auth/govbr/callback";

    // URL canônica de autorização OAuth2 do Gov.br
    const authUrl = `${ssoBase}/authorize?response_type=code&client_id=${encodeURIComponent(
      clientId.trim(),
    )}&scope=openid+email+phone+profile+govbr_confiabilidades&redirect_uri=${encodeURIComponent(
      callbackUrl.trim(),
    )}&state=${encodeURIComponent(signingToken)}`;

    return {
      isGovBrEnabled: true,
      authUrl,
      environment: env,
      minLevel: payload.min_level || "prata_ouro",
    };
  });

// ─── Assinatura Oficial com GOV.BR (Lei 14.063/2020) ──────────────────────────
// Esta operação é deliberadamente uma função server-only. O callback OAuth é a
// única fronteira autorizada a chamá-la depois de validar o authorization code.
const GovBrSealInputSchema = z.object({
  signingToken: z.string().trim().min(16).max(240),
  govBrLevel: z.enum(["prata", "ouro"]),
  cpf: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(240),
});

export async function signContractWithGovBr(rawInput: unknown) {
  const input = GovBrSealInputSchema.parse(rawInput);
  const supabase = getServerClient();
  const { data: envelope, error: envErr } = await supabase
    .from("signature_envelopes")
    .select(
      "id, contract_version_id, signing_token, status, expires_at, signer_name, signer_cpf, gov_br_verified, gov_br_level, signed_at",
    )
    .eq("signing_token", input.signingToken)
    .maybeSingle();

  if (envErr || !envelope) throw new Error("Envelope de assinatura inválido ou expirado.");
  const alreadyGovBrSigned = envelope.status === "signed" && envelope.gov_br_verified === true;
  const expiresAt = Date.parse(envelope.expires_at);
  if (
    (envelope.status !== "pending" && !alreadyGovBrSigned) ||
    (envelope.status === "pending" && (!Number.isFinite(expiresAt) || expiresAt <= Date.now()))
  ) {
    throw new Error("Envelope não está pendente ou expirou.");
  }
  const normalizedInputCpf = input.cpf.replace(/\D/g, "");
  const normalizedExpectedCpf = envelope.signer_cpf ? envelope.signer_cpf.replace(/\D/g, "") : null;
  if (normalizedInputCpf.length !== 11) {
    throw new Error("O CPF recebido da identidade Gov.br é inválido.");
  }
  if (
    envelope.signer_cpf &&
    (normalizedExpectedCpf === null ||
      normalizedExpectedCpf.length !== 11 ||
      normalizedExpectedCpf !== normalizedInputCpf)
  ) {
    throw new Error("A identidade Gov.br não corresponde ao signatário deste envelope.");
  }

  if (alreadyGovBrSigned) {
    if (envelope.gov_br_level !== input.govBrLevel || !envelope.signed_at) {
      throw new Error("A assinatura Gov.br existente não corresponde ao nível solicitado.");
    }
    const { data: evidence, error: evidenceError } = await supabase
      .from("signature_evidence")
      .select("id, signature_digest, consent_given, gov_br_verified, gov_br_level")
      .eq("envelope_id", envelope.id)
      .eq("consent_given", true)
      .eq("gov_br_verified", true)
      .eq("gov_br_level", input.govBrLevel)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (evidenceError || !evidence) {
      throw new Error("A assinatura Gov.br não possui evidência persistida confirmada.");
    }
    if (!evidence.id || !evidence.signature_digest) {
      throw new Error("A evidência Gov.br persistida está incompleta.");
    }
    const completion = await promoteContractAfterSignatures(supabase, envelope.contract_version_id);
    return {
      success: true,
      signedAt: envelope.signed_at,
      digest: evidence.signature_digest,
      govBrLevel: envelope.gov_br_level,
      ...completion,
    };
  }

  const digest = `GOVBR-${envelope.id}-${crypto.randomUUID()}`;
  const evidencePayload: Json = {
    ip_address: "127.0.0.1",
    user_agent: "Gov.br Cidadão (Assinador Avançado)",
    auth_method: "gov_br_federated",
    consent_given: true,
    signature_digest: digest,
    gov_br_verified: true,
    gov_br_raw_claims: {
      level: input.govBrLevel,
      cpf: input.cpf,
      name: input.name,
      authority: "ICP-Brasil / ITI / Gov.br",
    },
    evidence_manifest: {
      gov_br: true,
      level: input.govBrLevel,
      legal_basis: "Art. 4º, II da Lei Federal nº 14.063/2020",
    },
  };

  try {
    const finalized = await finalizeContractSignature(supabase, {
      envelopeId: envelope.id,
      signatureDigest: digest,
      evidencePayload,
      govBrLevel: input.govBrLevel,
    });
    return { success: true, digest, govBrLevel: input.govBrLevel, ...finalized };
  } catch {
    const { data: currentEnvelope, error: stateError } = await supabase
      .from("signature_envelopes")
      .select("status, signed_at, gov_br_verified, gov_br_level")
      .eq("id", envelope.id)
      .maybeSingle();
    if (stateError) {
      throw new Error("Não foi possível confirmar o estado da assinatura Gov.br.");
    }
    if (
      currentEnvelope?.status === "signed" &&
      currentEnvelope.gov_br_verified === true &&
      currentEnvelope.gov_br_level === input.govBrLevel &&
      currentEnvelope.signed_at
    ) {
      const { data: evidence, error: evidenceError } = await supabase
        .from("signature_evidence")
        .select("id, signature_digest, consent_given, gov_br_verified, gov_br_level")
        .eq("envelope_id", envelope.id)
        .eq("signature_digest", digest)
        .eq("consent_given", true)
        .eq("gov_br_verified", true)
        .eq("gov_br_level", input.govBrLevel)
        .maybeSingle();
      if (evidenceError || !evidence) {
        throw new Error("A evidência Gov.br desta tentativa não foi confirmada.");
      }
      const completion = await promoteContractAfterSignatures(supabase, envelope.contract_version_id);
      return {
        success: true,
        signedAt: currentEnvelope.signed_at,
        digest: evidence.signature_digest,
        govBrLevel: input.govBrLevel,
        ...completion,
      };
    }
    throw new Error("A assinatura Gov.br não foi confirmada; o envelope continua pendente.");
  }
}

// ─── Geração Automática de Contrato a partir de Pedido / Venda ────────────────

export const generateContractFromOrder = createServerFn({ method: "POST" })
  .validator(
    z.object({
      orderId: z.string().uuid(),
      templateTitle: z.string().optional(),
      publicToken: z.string().trim().min(16).max(200).optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getIdentity().catch(() => null);
    let orderQuery = supabase
      .from("orders")
      .select(
        `
        id, public_token, total_cents, customer_snapshot, items_snapshot, store_id,
        store:store_id (name, slug)
      `,
      )
      .eq("id", input.orderId);

    if (input.publicToken) {
      orderQuery = orderQuery.eq("public_token", input.publicToken);
    }

    const { data: order, error } = await orderQuery.single();

    if (error || !order) throw new Error("Pedido não encontrado.");

    const customer = (order.customer_snapshot as Record<string, any>) || {};
    const isPublicOrderAccess = Boolean(input.publicToken);
    const isTenantStaff = identity?.store_id === order.store_id;
    const isOrderCustomer = identity?.id && identity.id === customer.profile_id;
    if (!isPublicOrderAccess && !isTenantStaff && !isOrderCustomer) {
      throw new Error("Você não tem permissão para gerar contrato deste pedido.");
    }

    const clientName = customer.name || "Cliente";
    const clientCpf = customer.cpf || customer.document || "";
    const clientPhone = customer.phone || "";
    const clientEmail = customer.email || "";

    // Formata tabela GFM estruturada de itens a partir de items_snapshot
    const items = Array.isArray(order.items_snapshot) ? order.items_snapshot : [];
    const compiledItems =
      items.length > 0
        ? items.map((it: any) => {
            const qty = Number(it.quantity || 1);
            const unitCents = Number(it.unit_price_cents || it.price_cents || 0);
            const totalCents = Number(it.total_cents ?? unitCents * qty);
            return {
              title: String(it.title || it.name || "Item"),
              sku: it.sku || undefined,
              unit: it.unit || "un",
              quantity: qty,
              unitPriceCents: unitCents || (qty > 0 ? Math.round(totalCents / qty) : totalCents),
              totalPriceCents: totalCents,
            };
          })
        : [
            {
              title: `Pedido Comercial #${order.id.slice(0, 8)}`,
              unit: "pedido",
              quantity: 1,
              unitPriceCents: Number(order.total_cents || 0),
              totalPriceCents: Number(order.total_cents || 0),
            },
          ];

    const title = input.templateTitle || `Contrato Comercial · Pedido #${order.id.slice(0, 8)}`;
    const compiledOrderDoc = compileContractDocument({
      title,
      issuer: {
        name: (order.store as any)?.name || "Estabelecimento Parceiro Waesy",
      },
      customer: {
        name: clientName,
        document: clientCpf || "Identificado na assinatura",
        phone: clientPhone || "Não informado",
        email: clientEmail || "Não informado",
        address: customer.address || "",
      },
      items: compiledItems,
      customFields:
        customer.custom_fields && typeof customer.custom_fields === "object"
          ? customer.custom_fields
          : undefined,
      totalValueCents: Number(order.total_cents || 0),
      paymentConditions: String(customer.payment_method || "Conforme condições da compra"),
    });
    const contentMarkdown = compiledOrderDoc.contentMarkdown;

    // Idempotência: evita duplicar contrato para o mesmo pedido
    const { data: existingOrderContract } = await supabase
      .from("contracts")
      .select("id")
      .eq("order_id", order.id)
      .eq("store_id", order.store_id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existingOrderContract?.id) {
      return { success: true, contractId: existingOrderContract.id, alreadyExists: true };
    }

    // Cria o contrato no banco
    const { data: contract, error: cErr } = await supabase
      .from("contracts")
      .insert({
        creator_id: identity?.id || customer.profile_id || "00000000-0000-0000-0000-000000000000",
        store_id: order.store_id,
        order_id: order.id,
        title,
        category: "general_deal",
        status: "draft",
        current_version: 1,
      })
      .select()
      .single();

    if (cErr) {
      console.error("[contracts] Erro ao criar contrato para pedido:", cErr);
      throw new Error("Erro ao gerar contrato para o pedido.");
    }

    // Calcula hash SHA-256 e prepara a versão; só marca signing após o envelope.
    const textBuffer = new TextEncoder().encode(contentMarkdown);
    const hashBuffer = await crypto.subtle.digest("SHA-256", textBuffer);
    const hashHex = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    const autoFields = autoPositionSignatureFieldsFromContent(contentMarkdown, 1, 2);
    let version: any;
    let envelope: any;
    try {
      const versionResult = await supabase
        .from("contract_versions")
        .insert({
          contract_id: contract.id,
          version_number: 1,
          title,
          content_markdown: contentMarkdown,
          hash_sha256: hashHex,
          signature_fields: autoFields,
          page_count: 1,
          is_sealed: false,
          sealed_at: null,
        })
        .select()
        .single();
      if (versionResult.error || !versionResult.data) {
        throw new Error(
          `Falha ao criar versão: ${versionResult.error?.message || "resposta vazia"}`,
        );
      }
      version = versionResult.data;

      const envelopeResult = await supabase
        .from("signature_envelopes")
        .insert({
          contract_version_id: version.id,
          signer_name: clientName,
          signer_email: clientEmail || "cliente@waesy.com",
          signer_phone: clientPhone || null,
          signer_cpf: clientCpf || null,
          signer_profile_id: customer.profile_id || null,
          dispatch_channel: clientPhone ? "whatsapp" : "email",
          status: "pending",
        })
        .select()
        .single();
      if (envelopeResult.error || !envelopeResult.data) {
        throw new Error(
          `Falha ao criar envelope: ${envelopeResult.error?.message || "resposta vazia"}`,
        );
      }
      envelope = envelopeResult.data;

      const [sealResult, statusResult] = await Promise.all([
        supabase
          .from("contract_versions")
          .update({ is_sealed: true, sealed_at: new Date().toISOString() })
          .eq("id", version.id),
        supabase
          .from("contracts")
          .update({ status: "signing", updated_at: new Date().toISOString() })
          .eq("id", contract.id),
      ]);
      if (sealResult.error || statusResult.error) {
        throw new Error(
          `Falha ao finalizar contrato: ${sealResult.error?.message || statusResult.error?.message}`,
        );
      }
    } catch (error) {
      try {
        await rollbackGeneratedContract(supabase, contract.id);
      } catch (rollbackError) {
        console.error(
          "[contracts] Falha ao compensar contrato parcialmente gerado:",
          rollbackError,
        );
      }
      throw error;
    }

    const cleanPhone = clientPhone.replace(/\D/g, "");
    const signingUrl = `/assinar/${envelope.signing_token}`;
    const fullUrl = `https://waesy.com${signingUrl}`;
    const waMsg = encodeURIComponent(
      `Olá ${clientName}, seu contrato do pedido está pronto para assinatura digital segura:\n\n${fullUrl}`,
    );
    const whatsappLink = cleanPhone ? `https://wa.me/${cleanPhone}?text=${waMsg}` : null;

    return {
      contract,
      envelope,
      signingUrl,
      whatsappLink,
    };
  });

// ─── 7.2. GERAÇÃO AUTOMÁTICA DE CONTRATO A PARTIR DE NEGOCIAÇÃO / PROPOSTA ACEITA ─
export const generateContractFromDeal = createServerFn({ method: "POST" })
  .validator(
    z.object({
      dealId: z.string().uuid(),
      templateId: z.string().optional(),
      sectionConfig: z
        .object({
          showItemsTable: z.boolean().optional(),
          showSpecsTable: z.boolean().optional(),
          showItineraryTable: z.boolean().optional(),
          showPassengersTable: z.boolean().optional(),
          showFinancialTable: z.boolean().optional(),
          showCustomFieldsTable: z.boolean().optional(),
          includeLegalClauses: z.boolean().optional(),
        })
        .optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getIdentity();
    if (!identity?.id) throw new Error("Não autenticado.");

    const { data: deal, error: dErr } = await supabase
      .from("deals")
      .select(
        `
        id, classified_id, buyer_id, seller_id, proposed_price_cents, installments_count,
        deal_type, terms, start_date, end_date, nights_count,
        classified:classified_id (id, store_id, title, category, location_name, attributes),
        buyer:buyer_id (id, full_name, phone, cpf, tax_id),
        seller:seller_id (id, full_name, phone, cpf, tax_id)
      `,
      )
      .eq("id", input.dealId)
      .single();

    if (dErr || !deal) throw new Error("Negociação não encontrada.");

    if (deal.buyer_id !== identity.id && deal.seller_id !== identity.id) {
      throw new Error("Acesso negado a esta negociação.");
    }

    const buyer = (deal.buyer as any) || {};
    const seller = (deal.seller as any) || {};
    const classified = (deal.classified as any) || {};
    const attrs =
      classified.attributes && typeof classified.attributes === "object"
        ? (classified.attributes as Record<string, unknown>)
        : {};

    const [{ data: dealEvents }, { data: storeRow }] = await Promise.all([
      supabase
        .from("deal_events")
        .select("event_type, payload, created_at")
        .eq("deal_id", deal.id)
        .order("created_at", { ascending: true })
        .limit(20),
      classified.store_id
        ? supabase
            .from("stores")
            .select("id, name, cnpj, address, city, state, phone, email, primary_niche_id, settings")
            .eq("id", classified.store_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const rawEventCustom: Record<string, unknown> = {};
    for (const ev of dealEvents || []) {
      const payload =
        ev.payload && typeof ev.payload === "object" ? (ev.payload as Record<string, any>) : {};
      Object.assign(
        rawEventCustom,
        normalizeCustomFieldMap(payload.custom_answers || {}),
        normalizeCustomFieldMap(payload.structured_selection || {}),
      );
    }

    const scalarAttrs: Record<string, unknown> = {};
    const specs: Array<{ label: string; value: string }> = [
      { label: "Modalidade", value: deal.deal_type === "rental" ? "Locação / Reserva" : "Compra e Venda" },
      { label: "Localização", value: String(classified.location_name || "Local acordado") },
    ];
    if (deal.start_date || deal.end_date) {
      const startLabel = deal.start_date
        ? new Date(deal.start_date).toLocaleDateString("pt-BR")
        : "A definir";
      const endLabel = deal.end_date
        ? new Date(deal.end_date).toLocaleDateString("pt-BR")
        : "A definir";
      specs.push({
        label: "Período",
        value: `${startLabel} a ${endLabel}${deal.nights_count ? ` (${deal.nights_count} diária(s))` : ""}`,
      });
    }
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === "") continue;
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
        scalarAttrs[k] = v;
        specs.push({
          label: formatDynamicFieldLabel(k),
          value: formatFieldPrimitiveValue(v),
        });
      }
    }

    const mergedCustomFields = normalizeCustomFieldMap({
      ...scalarAttrs,
      ...rawEventCustom,
    });

    const isRental = deal.deal_type === "rental";
    const resolvedNicheHint =
      (storeRow as any)?.primary_niche_id ||
      ((storeRow as any)?.settings && typeof (storeRow as any).settings === "object"
        ? ((storeRow as any).settings as any).niche_id || ((storeRow as any).settings as any).niche
        : undefined) ||
      attrs.niche_id ||
      (classified.category === "vehicle" || classified.category === "vehicles"
        ? "automotive"
        : isRental || classified.category === "real_estate"
        ? "real_estate"
        : classified.category || "general_deal");

    const title = isRental
      ? `Contrato de Locação — ${classified.title || "Imóvel"}`
      : `Contrato de Compra e Venda — ${classified.title || "Acordo"}`;

    const totalCents = Number(deal.proposed_price_cents || 0);
    const qty = isRental && Number(deal.nights_count || 0) > 1 ? Number(deal.nights_count) : 1;
    const unitCents = qty > 1 ? Math.round(totalCents / qty) : totalCents;
    const installmentsCount = Math.max(1, Number(deal.installments_count || 1));
    const perInstallmentCents = Math.round(totalCents / installmentsCount);
    const installments =
      installmentsCount > 1 && installmentsCount <= 24
        ? Array.from({ length: installmentsCount }, (_, idx) => ({
            installmentNumber: `${idx + 1}/${installmentsCount}`,
            dueDate: idx === 0 ? "Na assinatura" : `${idx * 30} dias`,
            amountCents:
              idx === installmentsCount - 1
                ? totalCents - perInstallmentCents * (installmentsCount - 1)
                : perInstallmentCents,
            method: "Conforme negociação",
          }))
        : [];

    const compiledDeal = compileContractDocument({
      title,
      nicheHint: resolvedNicheHint,
      templateId: input.templateId || undefined,
      sectionConfig: input.sectionConfig,
      issuer: {
        name: (storeRow as any)?.name || seller.full_name || "Contratado / Vendedor",
        document: (storeRow as any)?.cnpj || seller.cpf || seller.tax_id || "Não informado",
        address: (storeRow as any)?.address || "",
        cityState: [(storeRow as any)?.city, (storeRow as any)?.state].filter(Boolean).join(" / "),
        phone: (storeRow as any)?.phone || seller.phone || "",
        email: (storeRow as any)?.email || seller.email || "",
      },
      customer: {
        name: buyer.full_name || "Comprador / Locatário",
        document: buyer.cpf || buyer.tax_id || "Não informado",
        phone: buyer.phone || "",
        email: buyer.email || "",
      },
      items: [
        {
          title: classified.title || (isRental ? "Locação / Reserva" : "Produto / Serviço"),
          unit: isRental ? "diária/período" : "un",
          quantity: qty,
          unitPriceCents: unitCents,
          totalPriceCents: totalCents,
        },
      ],
      specs,
      installments,
      customFields: mergedCustomFields,
      totalValueCents: totalCents,
      paymentConditions:
        deal.terms ||
        `Valor ajustado em ${installmentsCount}x parcela(s) conforme aceite registrado no ecossistema Waesy.`,
      travelStartDate: deal.start_date || null,
      travelEndDate: deal.end_date || null,
      destination: classified.location_name || null,
    });

    const category = isRental
      ? "real_estate_rental"
      : compiledDeal.nicheId === "automotive"
      ? "vehicle_sale"
      : compiledDeal.nicheId === "tourism"
      ? "tourism"
      : "general_deal";
    const contentMarkdown = compiledDeal.contentMarkdown;

    // Idempotência: evita duplicar contrato para o mesmo deal
    const { data: existingDealContract } = await supabase
      .from("contracts")
      .select("id")
      .eq("deal_id", deal.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existingDealContract?.id) {
      return { success: true, contractId: existingDealContract.id, alreadyExists: true };
    }

    const { data: contract, error: cErr } = await supabase
      .from("contracts")
      .insert({
        creator_id: identity.id,
        store_id: classified.store_id || null,
        deal_id: deal.id,
        title,
        category,
        status: "draft",
        current_version: 1,
        metadata: {
          source: "deal",
          deal_id: deal.id,
          classified_id: classified.id || null,
          package_summary: compiledDeal.summaryText,
          template_id: compiledDeal.templateIdUsed,
        },
      })
      .select()
      .single();

    if (cErr || !contract) {
      console.error("[contracts] Erro ao criar contrato para negociação:", cErr);
      throw new Error("Erro ao criar contrato para a negociação.");
    }

    const textBuffer = new TextEncoder().encode(contentMarkdown);
    const hashBuffer = await crypto.subtle.digest("SHA-256", textBuffer);
    const hashHex = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const autoFields = autoPositionSignatureFieldsFromContent(contentMarkdown, 1, 2);
    const otherParty = identity.id === deal.buyer_id ? seller : buyer;
    let version: any;
    let envelope: any;
    try {
      const versionResult = await supabase
        .from("contract_versions")
        .insert({
          contract_id: contract.id,
          version_number: 1,
          title,
          content_markdown: contentMarkdown,
          clauses: compiledDeal.clauses,
          variables: compiledDeal.variablesApplied,
          hash_sha256: hashHex,
          signature_fields: autoFields,
          page_count: 1,
          is_sealed: false,
          sealed_at: null,
        })
        .select()
        .single();
      if (versionResult.error || !versionResult.data) {
        throw new Error(
          `Falha ao criar versão: ${versionResult.error?.message || "resposta vazia"}`,
        );
      }
      version = versionResult.data;

      const envelopeResult = await supabase
        .from("signature_envelopes")
        .insert({
          contract_version_id: version.id,
          signer_name: otherParty.full_name || "Contraparte",
          signer_email: otherParty.email || "contato@waesy.com",
          signer_phone: otherParty.phone || null,
          signer_cpf: otherParty.document || null,
          signer_profile_id: otherParty.id || null,
          dispatch_channel: otherParty.phone ? "whatsapp" : "email",
          status: "pending",
        })
        .select()
        .single();
      if (envelopeResult.error || !envelopeResult.data) {
        throw new Error(
          `Falha ao criar envelope: ${envelopeResult.error?.message || "resposta vazia"}`,
        );
      }
      envelope = envelopeResult.data;

      const [sealResult, statusResult] = await Promise.all([
        supabase
          .from("contract_versions")
          .update({ is_sealed: true, sealed_at: new Date().toISOString() })
          .eq("id", version.id),
        supabase
          .from("contracts")
          .update({ status: "signing", updated_at: new Date().toISOString() })
          .eq("id", contract.id),
      ]);
      if (sealResult.error || statusResult.error) {
        throw new Error(
          `Falha ao finalizar contrato: ${sealResult.error?.message || statusResult.error?.message}`,
        );
      }
    } catch (error) {
      try {
        await rollbackGeneratedContract(supabase, contract.id);
      } catch (rollbackError) {
        console.error(
          "[contracts] Falha ao compensar contrato parcialmente gerado:",
          rollbackError,
        );
      }
      throw error;
    }

    const cleanPhone = (otherParty.phone || "").replace(/\D/g, "");
    const signingUrl = `/assinar/${envelope.signing_token}`;
    const fullUrl = `https://waesy.com${signingUrl}`;
    const waMsg = encodeURIComponent(
      `Olá ${otherParty.full_name || ""}, o contrato da nossa negociação está pronto para assinatura digital segura:\n\n${fullUrl}`,
    );
    const whatsappLink = cleanPhone ? `https://wa.me/${cleanPhone}?text=${waMsg}` : null;

    return {
      contract,
      envelope,
      signingUrl,
      whatsappLink,
    };
  });

// ─── 8. QUITAÇÃO DE CONTRATO E EMISSÃO DE TERMO DE QUITAÇÃO (SHA-256) ────────
export const settleContractAndIssueDischarge = createServerFn({ method: "POST" })
  .validator(
    z.object({
      contractId: z.string().uuid(),
      notes: z.string().optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) throw new Error("Não autenticado.");

    // Busca o contrato
    const { data: contract, error: cErr } = await supabase
      .from("contracts")
      .select("*, store:store_id (name, slug, id)")
      .eq("id", input.contractId)
      .single();

    if (cErr || !contract) throw new Error("Contrato não encontrado.");
    assertStoreAccess(identity, STAFF_ROLES, contract.store_id);

    const nowIso = new Date().toISOString();
    const dischargePayload = `DISCHARGE|CONTRACT:${contract.id}|STORE:${contract.store_id}|AT:${nowIso}|NOTES:${input.notes || "NONE"}`;
    const buffer = new TextEncoder().encode(dischargePayload);
    const hashBuf = await crypto.subtle.digest("SHA-256", buffer);
    const dischargeHash = Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    // Atualiza status do contrato para quitado com selo criptográfico
    const { data: updated, error: uErr } = await supabase
      .from("contracts")
      .update({
        is_settled: true,
        discharge_hash_sha256: dischargeHash,
        discharge_issued_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", input.contractId)
      .select()
      .single();

    if (uErr) {
      console.error("[contracts] Erro ao registrar quitação de contrato:", uErr);
      throw new Error("Falha ao registrar quitação no ledger.");
    }

    return {
      contractId: contract.id,
      title: contract.title,
      isSettled: true,
      dischargeHash,
      dischargeIssuedAt: nowIso,
      verificationCode: contract.verification_code,
    };
  });

// ─── 9. BANCO CENTRALIZADO DE MODELOS DE CONTRATOS & MINUTAS JURÍDICAS ────────
import {
  ADVANCED_CONTRACT_TEMPLATES,
  ContractTemplateDefinition,
} from "@/lib/data/advanced-contract-templates";

const listContractTemplatesSchema = z.object({
  category: z.string().optional(),
  query: z.string().optional().default(""),
});

export const listContractTemplates = createServerFn({ method: "GET" })
  .validator((data: unknown) => listContractTemplatesSchema.parse(data))
  .handler(async ({ data }) => {
    const { category, query } = data;
    const cleanQuery = sanitizePostgrestFilterValue(query).toLowerCase();

    try {
      const supabase = getServerClient();
      const identity = await getIdentity().catch(() => null);
      let dbQuery = supabase.from("contract_templates").select("*");

      if (identity?.store_id) {
        dbQuery = dbQuery.or(`store_id.is.null,store_id.eq.${identity.store_id}`);
      } else {
        dbQuery = dbQuery.is("store_id", null);
      }

      if (category) {
        dbQuery = dbQuery.eq("category", category);
      }

      if (cleanQuery) {
        dbQuery = dbQuery.or(`title.ilike.%${cleanQuery}%,summary.ilike.%${cleanQuery}%`);
      }

      const { data: dbTemplates, error } = await dbQuery;

      if (!error && dbTemplates && dbTemplates.length > 0) {
        return {
          templates: dbTemplates as ContractTemplateDefinition[],
          source: "database" as const,
        };
      }
    } catch {
      // Fallback gracioso in-memory
    }

    let filtered = ADVANCED_CONTRACT_TEMPLATES;

    if (category) {
      filtered = filtered.filter((t) => t.category === category);
    }

    if (cleanQuery) {
      filtered = filtered.filter(
        (t) =>
          t.title.toLowerCase().includes(cleanQuery) ||
          t.summary.toLowerCase().includes(cleanQuery) ||
          t.legal_framework.toLowerCase().includes(cleanQuery),
      );
    }

    return {
      templates: filtered,
      source: "canonical_library" as const,
    };
  });

const generateContractFromTemplateSchema = z.object({
  templateId: z.string(),
  variables: z.record(z.string()),
});

export const generateContractDocument = createServerFn({ method: "POST" })
  .validator((data: unknown) => generateContractFromTemplateSchema.parse(data))
  .handler(async ({ data }) => {
    const { templateId, variables } = data;

    const template = ADVANCED_CONTRACT_TEMPLATES.find((t) => t.id === templateId);

    if (!template) {
      throw new Error(`Modelo de contrato ${templateId} não encontrado.`);
    }

    // Interpolação de variáveis em cada cláusula
    const compiledClauses = template.clauses.map((clause) => {
      let content = clause.content;
      for (const [key, value] of Object.entries(variables)) {
        const regex = new RegExp(`{{${key}}}`, "g");
        content = content.replace(regex, value);
      }
      return {
        ...clause,
        content,
      };
    });

    return {
      title: template.title,
      category: template.category,
      legal_framework: template.legal_framework,
      compiledClauses,
      generatedAt: new Date().toISOString(),
    };
  });


// ─── Preparação de Envelope de Assinatura Presencial em Balcão (Tablet) ────────

export const getOrPrepareCountertopEnvelope = createServerFn({ method: "POST" })
  .validator(
    z.object({
      contractId: z.string().uuid(),
      signerName: z.string().trim().optional(),
      signerCpf: z.string().trim().optional(),
    })
  )
  .handler(async ({ data }) => {
    const { contractId, signerName, signerCpf } = data;
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity?.id) throw new Error("Acesso não autenticado.");

    // Busca o contrato e sua versão ativa
    const { data: contract, error: cErr } = await supabase
      .from("contracts")
      .select(
        `
        id, store_id, title, category, status, verification_code,
        versions:contract_versions (
          id, version_number, title, content_markdown, clauses,
          envelopes:signature_envelopes (*)
        )
      `
      )
      .eq("id", contractId)
      .single();

    if (cErr || !contract) throw new Error("Contrato não encontrado.");
    assertStoreAccess(identity, STAFF_ROLES, contract.store_id);

    const versions = (contract.versions || []).sort(
      (a: any, b: any) => (b.version_number || 0) - (a.version_number || 0)
    );
    const latestVersion = versions[0];
    if (!latestVersion) throw new Error("O contrato não possui nenhuma versão de texto.");

    // Se já existe envelope pendente para assinatura, reutiliza o token
    const existingEnvelopes = latestVersion.envelopes || [];
    const pendingEnv = existingEnvelopes.find(
      (e: any) => e.status === "pending" || e.status === "sent"
    );

    if (pendingEnv?.signing_token) {
      return {
        contractId: contract.id,
        versionId: latestVersion.id,
        envelopeId: pendingEnv.id,
        signingToken: pendingEnv.signing_token,
        contractTitle: contract.title,
        contentMarkdown: latestVersion.content_markdown || "",
        signerName: pendingEnv.signer_name || signerName || "Signatário Presencial",
        signerCpf: pendingEnv.signer_cpf || signerCpf || "",
      };
    }

    // Caso não exista envelope prévio, emite envelope presencial imediato
    const signingToken = crypto.randomUUID().replace(/-/g, "");

    const { data: newEnv, error: envErr } = await supabase
      .from("signature_envelopes")
      .insert({
        contract_version_id: latestVersion.id,
        signer_name: signerName || "Signatário Presencial",
        signer_email: "balcao@presencial.waesy.com",
        signer_cpf: signerCpf || null,
        signer_role: "client",
        auth_level: "biometric",
        dispatch_channel: "in_person",
        signing_token: signingToken,
        status: "pending",
      })
      .select()
      .single();

    if (envErr || !newEnv) {
      throw new Error(
        `Falha ao preparar envelope de balcão: ${envErr?.message || "Erro desconhecido"}`
      );
    }

    if (contract.status === "draft") {
      await supabase
        .from("contracts")
        .update({ status: "signing", updated_at: new Date().toISOString() })
        .eq("id", contract.id);
    }

    return {
      contractId: contract.id,
      versionId: latestVersion.id,
      envelopeId: newEnv.id,
      signingToken: newEnv.signing_token,
      contractTitle: contract.title,
      contentMarkdown: latestVersion.content_markdown || "",
      signerName: newEnv.signer_name,
      signerCpf: newEnv.signer_cpf || "",
    };
  });
