/**
 * whatsapp-voice-ai.functions.ts — Motor de Voz & IA para Atendimento WhatsApp
 * 
 * Suporte integral a:
 * 1. Transcrição de Áudio Inbound (STT via Whisper)
 * 2. Síntese de Voz com Personas & Ambientes Acústicos (TTS com vozes neurais, sotaques e ambiência)
 * 3. Despacho como Nota de Voz Nativa PTT (Push-To-Talk) via Evolution API
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess, STAFF_ROLES } from "@/lib/server-access";
import { getAllActiveKeysForProvider } from "@/services/api-orchestrator.functions";
import {
  extractMediaAndChatToLeadAndKnowledge,
  resolveVoiceProviderKey,
  synthesizeHumanPtBrVoiceServer,
  transcribeAudioMediaServer,
} from "@/services/whatsapp-media-intelligence.server";

export { resolveVoiceProviderKey };

export const voicePersonaSchema = z.object({
  gender: z.enum(["female", "male"]).default("female"),
  age: z.enum(["young", "adult", "senior"]).default("adult"),
  accent: z.enum(["paulista", "carioca", "mineiro", "gaucho", "nordestino", "neutro"]).default("neutro"),
  environment: z.enum(["studio", "office", "phone_call"]).default("studio"),
});

export type VoicePersona = z.infer<typeof voicePersonaSchema>;

export const transcribeWhatsAppAudioSchema = z.object({
  threadId: z.string().uuid(),
  messageId: z.string().uuid(),
  audioUrl: z.string().url().optional(),
});

export type TranscribeWhatsAppAudioInput = z.infer<typeof transcribeWhatsAppAudioSchema>;

/**
 * 1. Server Function: Transcrever Áudio Inbound (STT)
 */
export const transcribeWhatsAppAudioMessage = createServerFn({ method: "POST" })
  .validator(transcribeWhatsAppAudioSchema)
  .handler(async ({ data }) => {
    const { threadId, messageId, audioUrl } = data;
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Não autorizado");

    const db = getServerClient();
    const { data: thread } = await db
      .from("chat_threads")
      .select("id, store_id")
      .eq("id", threadId)
      .maybeSingle();

    if (!thread) throw new Error("Conversa não encontrada");
    assertStoreAccess(identity, STAFF_ROLES, thread.store_id);

    const res = await transcribeAudioMediaServer({
      db,
      storeId: thread.store_id,
      threadId,
      messageId,
      ownerId: identity.id,
      audioUrlOverride: audioUrl ?? null,
    });

    if (!res.ok || !res.transcript) {
      throw new Error(
        res.reason ||
          "Transcrição de áudio indisponível: verifique a mídia ou configure uma chave Groq/OpenAI em Integrações > Cofre IA.",
      );
    }

    return {
      transcript: res.transcript,
      cached: res.status === "cached",
      ...(res.audioUri ? { audioDataUri: res.audioUri } : {}),
    };
  });

export const analyzeChatMediaWithAi = createServerFn({ method: "POST" })
  .validator(
    z.object({
      threadId: z.string().uuid(),
      messageId: z.string().uuid().optional(),
      mediaUrl: z.string().optional().nullable(),
      caption: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Não autorizado");

    const db = getServerClient();
    const { data: thread } = await db
      .from("chat_threads")
      .select("id, store_id, lead_id")
      .eq("id", data.threadId)
      .maybeSingle();

    if (!thread) throw new Error("Conversa não encontrada");
    assertStoreAccess(identity, STAFF_ROLES, thread.store_id);

    const [{ data: storeRow }, { data: productRows }, { data: classifiedRows }] = await Promise.all([
      db.from("stores").select("id, primary_niche_id, settings").eq("id", thread.store_id).maybeSingle(),
      db
        .from("products")
        .select("title")
        .eq("store_id", thread.store_id)
        .eq("status", "published")
        .limit(15),
      db
        .from("classifieds")
        .select("title")
        .eq("store_id", thread.store_id)
        .eq("status", "active")
        .limit(10),
    ]);

    const availableTitles = [...(productRows || []), ...(classifiedRows || [])]
      .map((l: any) => String(l.title || "").trim())
      .filter(Boolean);

    const storeSettings = (storeRow?.settings && typeof storeRow.settings === "object" ? storeRow.settings : {}) as Record<string, any>;
    const resolvedStoreNiche =
      String((storeRow as any)?.primary_niche_id || storeSettings.niche || storeSettings.segment || "generic").trim() || "generic";

    const extraction = await extractMediaAndChatToLeadAndKnowledge({
      db,
      storeId: thread.store_id,
      threadId: thread.id,
      messageId: data.messageId ?? null,
      leadId: thread.lead_id ?? null,
      ownerId: identity.id,
      mediaUrl: data.mediaUrl ?? null,
      caption: data.caption ?? null,
      storeNiche: resolvedStoreNiche,
      availableCatalogTitles: availableTitles,
    });

    if (!extraction.ok || !extraction.summary) {
      throw new Error(extraction.reason || "Não foi possível analisar esta mídia com IA.");
    }

    return extraction;
  });

export const generateAiVoiceAudioSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  persona: voicePersonaSchema.default({}),
});

export type GenerateAiVoiceAudioInput = z.infer<typeof generateAiVoiceAudioSchema>;

/**
 * 2. Server Function: Gerar Áudio com Persona & Efeito Acústico de Ambiente (TTS)
 */
export const generateAiVoiceAudio = createServerFn({ method: "POST" })
  .validator(generateAiVoiceAudioSchema)
  .handler(async ({ data: { text, persona } }) => {
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Não autorizado");
    if (identity.store_id) {
      assertStoreAccess(identity);
    }

    const synthesized = await synthesizeHumanPtBrVoiceServer({
      text,
      ownerId: identity.id,
      storeId: identity.store_id ?? undefined,
      gender: persona.gender,
      age: persona.age,
      accent: persona.accent,
      environment: persona.environment,
    });

    return {
      audioDataUri: synthesized.audioDataUri,
      durationSeconds: synthesized.durationSeconds,
      mappedVoice: synthesized.mappedVoice,
      providerUsed: synthesized.providerUsed,
      persona,
      speechInput: synthesized.speechInput,
    };
  });

export const sendAiVoiceNoteToWhatsAppSchema = z.object({
  threadId: z.string().uuid(),
  storeId: z.string().uuid().optional(),
  text: z.string().min(1),
  audioDataUri: z.string().min(10),
  persona: voicePersonaSchema.optional(),
});

export type SendAiVoiceNoteToWhatsAppInput = z.infer<typeof sendAiVoiceNoteToWhatsAppSchema>;

/**
 * 3. Server Function: Despachar Nota de Voz PTT no WhatsApp
 */
export const sendAiVoiceNoteToWhatsApp = createServerFn({ method: "POST" })
  .validator(sendAiVoiceNoteToWhatsAppSchema)
  .handler(async ({ data: { threadId, storeId: inputStoreId, text, audioDataUri, persona } }) => {
    const identity = await getServerIdentity();
    const storeId = inputStoreId || identity.store_id;
    if (!storeId) throw new Error("Loja obrigatória.");
    assertStoreAccess(identity, ["owner", "admin", "manager", "operator", "staff"], storeId);

    const db = getServerClient();
    const { data: thread } = await db
      .from("chat_threads")
      .select("id, store_id, channel_instance_id, context_type, entity_id, primary_phone_e164, metadata")
      .eq("id", threadId)
      .eq("store_id", storeId)
      .single();

    if (!thread) throw new Error("Conversa não encontrada.");

    const isInstagramThread = thread.context_type === "instagram";
    const threadMeta = ((thread.metadata as any) || {}) as Record<string, any>;
    const waAlt = typeof threadMeta.whatsapp_jid_alt === "string" ? threadMeta.whatsapp_jid_alt.trim() : "";
    const waJid = typeof threadMeta.whatsapp_jid === "string" ? threadMeta.whatsapp_jid.trim() : "";
    const recipientPhone = isInstagramThread
      ? (typeof threadMeta.instagram_scoped_id === "string" && threadMeta.instagram_scoped_id.trim()) ||
        thread.entity_id ||
        null
      : (waAlt && !waAlt.endsWith("@lid") ? waAlt.replace(/@.*$/, "") : null) ||
        threadMeta.customer_phone ||
        threadMeta.phone ||
        (waJid.endsWith("@lid") || waJid.endsWith("@g.us") ? waJid : null) ||
        (thread as any).primary_phone_e164 ||
        thread.entity_id ||
        null;

    if (!recipientPhone) {
      throw new Error(
        isInstagramThread
          ? "Identificador do destinatário no Instagram não disponível."
          : "Número de telefone do destinatário não disponível.",
      );
    }

    // Faz upload do áudio para o bucket privado `chat-media-private` para obter URL HTTPS assinada
    // (compatível com Meta Cloud API e Evolution API v2 sem estourar payload de banco)
    let resolvedAudioUrl = audioDataUri;
    let storagePath: string | null = null;
    const detectedMime = audioDataUri.startsWith("data:audio/mpeg") ? "audio/mpeg" : "audio/ogg; codecs=opus";
    if (audioDataUri.startsWith("data:")) {
      const { uploadVoiceAudioToPrivateStorage } = await import("./whatsapp-ai-orchestrator.server");
      const uploaded = await uploadVoiceAudioToPrivateStorage({
        db,
        storeId,
        audioDataUriOrBuffer: audioDataUri,
        mimeType: detectedMime,
      });
      if (uploaded?.signedUrl) {
        resolvedAudioUrl = uploaded.signedUrl;
        storagePath = uploaded.storagePath;
      }
    }

    const recordingDelayMs = Math.min(4800, Math.max(1400, text.trim().length * 24));
    const payloadObj = {
      media: {
        type: "audio",
        url: resolvedAudioUrl,
        storage_bucket: storagePath ? "chat-media-private" : null,
        storage_path: storagePath,
        mimetype: detectedMime,
        caption: text,
        hydrated_at: new Date().toISOString(),
      },
      voice_note: true,
      ptt: true,
      encoding: true,
      recording_delay_ms: recordingDelayMs,
      transcript: text,
      persona: persona || null,
      origin: "waesy_voice_studio",
      sender_id: identity.id,
      sender_name: identity.name || identity.fullName || "Atendente",
    };

    // 0. Valida módulos Atendimento/WhatsApp + IA Copilot e instância REALMENTE conectada ANTES de gravar mensagem
    const { requireStoreModuleAccess } = await import("@/lib/auth-guards.server");
    const { requireStoreConnectedWhatsApp } = await import(
      "@/lib/whatsapp/whatsapp-connection-ssot.server"
    );
    await requireStoreModuleAccess("module_omnichannel_whatsapp", storeId, { db, identity });
    await requireStoreModuleAccess("module_ai_copilot_voice", storeId, { db, identity });

    let preferredInstanceId: string | null = thread.channel_instance_id || null;
    if (isInstagramThread && !preferredInstanceId) {
      const { data: igInst } = await db
        .from("whatsapp_channel_instances")
        .select("id")
        .eq("store_id", storeId)
        .eq("provider", "instagram_graph_api")
        .eq("is_active", true)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (igInst?.id) preferredInstanceId = igInst.id;
    }

    const connectedInstance = await requireStoreConnectedWhatsApp(
      db,
      storeId,
      preferredInstanceId,
    );
    const resolvedInstanceId = connectedInstance.id;
    const resolvedProvider =
      connectedInstance.provider || (isInstagramThread ? "instagram_graph_api" : "evolution_api");

    // 1. Grava a mensagem em chat_messages
    const { data: insertedMsg, error: msgErr } = await db
      .from("chat_messages")
      .insert({
        store_id: storeId,
        thread_id: threadId,
        channel: isInstagramThread ? "instagram" : "whatsapp",
        provider_name: resolvedProvider,
        message: text,
        message_type: "audio",
        is_staff_reply: true,
        delivery_status: "pending",
        attachments: [resolvedAudioUrl],
        payload: payloadObj,
      })
      .select("id, created_at")
      .single();

    if (msgErr || !insertedMsg) throw new Error(`Falha ao registrar mensagem de áudio: ${msgErr?.message}`);

    // 2. Enfileira na outbox para entrega como Nota de Voz Nativa PTT (Evolution API /message/sendWhatsAppAudio)
    const idempotencyKey = `voice_note:${insertedMsg.id}:${Date.now()}`;
    const { data: outboxRow, error: outboxErr } = await db
      .from("whatsapp_outbox")
      .insert({
        store_id: storeId,
        thread_id: threadId,
        channel_instance_id: resolvedInstanceId,
        provider: resolvedProvider,
        idempotency_key: idempotencyKey,
        recipient_phone: recipientPhone,
        message_type: "audio",
        payload: {
          media_url: resolvedAudioUrl,
          storage_path: storagePath,
          mimetype: detectedMime,
          voice_note: true,
          ptt: true,
          encoding: true,
          simulate_presence: true,
          recording_delay_ms: recordingDelayMs,
          text,
          transcript: text,
          chat_message_id: insertedMsg.id,
        },
        status: "pending",
      })
      .select("id")
      .single();
    if (outboxErr) throw new Error(`Falha ao enfileirar nota de voz: ${outboxErr.message}`);

    // 3. Disparo imediato da outbox e verificação real da entrega
    let workerError: string | null = null;
    try {
      const { runWhatsAppOutboxWorker } = await import("./whatsapp-outbox.worker");
      await runWhatsAppOutboxWorker({ batchSize: 3 });
    } catch (workerErr: any) {
      workerError = workerErr?.message || "Falha ao executar worker da outbox.";
      console.warn("[whatsapp-voice-ai] Falha ao executar worker imediato da outbox:", workerErr);
    }

    if (outboxRow?.id) {
      const { data: outboxCheck } = await db
        .from("whatsapp_outbox")
        .select("status, last_error_message")
        .eq("id", outboxRow.id)
        .maybeSingle();
      const outStatus = String(outboxCheck?.status || "").toLowerCase();
      if (outStatus === "failed" || outStatus === "dead_letter") {
        throw new Error(
          outboxCheck?.last_error_message ||
            workerError ||
            "O provedor WhatsApp rejeitou o envio da nota de voz.",
        );
      }
    }

    const voiceNowIso = new Date().toISOString();
    await db
      .from("chat_threads")
      .update({
        updated_at: voiceNowIso,
        last_message_text: `[Nota de voz]: ${text.slice(0, 50)}...`,
        last_message_at: voiceNowIso,
        last_staff_reply_at: voiceNowIso,
        last_message_is_staff: true,
      } as any)
      .eq("id", threadId);

    return {
      success: true,
      messageId: insertedMsg.id,
      threadId,
    };
  });
