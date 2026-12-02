import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/crypto-vault.server", () => ({
  decryptSecret: (value: string) => value,
  encryptSecret: (value: string) => value,
}));

const { mockVaultKeys } = vi.hoisted(() => ({
  mockVaultKeys: new Map<string, Array<{ rawKey: string }>>(),
}));

vi.mock("@/services/api-orchestrator.functions", () => ({
  getAllActiveKeysForProvider: async (provider: string) => mockVaultKeys.get(provider) || [],
  executeUnifiedAiCall: vi.fn(),
}));

import {
  chooseCanonicalContactDisplayName,
  extractEditedMessageEvent,
  extractQuotedMessageContext,
  extractReactionEvent,
  extractStructuredLocation,
  extractStructuredVCardContacts,
  isEphemeralProviderAvatarUrl,
  mergeOmnichannelReactionArray,
  persistRemoteAvatarToStorage,
} from "@/services/omnichannel-contact-enrichment.server";
import { normalizeUnofficialIncomingMessage } from "@/services/whatsapp-provider-webhook.server";
import { sendWithWhatsAppAdapter, type OutboundInstance } from "@/services/whatsapp-outbound-adapters.server";
import {
  buildOutboxDispatchSpecFromStaffMessage,
  storeAiAutomationConfigSchema,
} from "@/services/chat.functions";
import {
  cleanTextForNaturalPtBrSpeech,
  shouldReplyWithContextualVoiceNote,
  synthesizeHumanPtBrVoiceServer,
  transcribeAudioMediaServer,
} from "@/services/whatsapp-media-intelligence.server";
import {
  resolveDefaultSkillSlugForNiche,
  sanitizeAiSmellFromWhatsAppReply,
} from "@/lib/ai/niche-agent-engine";
import {
  detectInboundIntent,
  isConcreteDetailedCustomerDemand,
} from "@/services/whatsapp-automation-runtime.server";

function createInMemoryMediaDb() {
  const uploadedFiles = new Map<string, { bucket: string; contentType: string; bytes: number }>();
  const messages: Array<Record<string, any>> = [];
  const threads: Array<Record<string, any>> = [];
  const leads: Array<Record<string, any>> = [];

  const db = {
    __uploadedFiles: uploadedFiles,
    __messages: messages,
    __threads: threads,
    __leads: leads,
    storage: {
      from(bucket: string) {
        return {
          async upload(path: string, body: Uint8Array, opts: { contentType: string }) {
            uploadedFiles.set(`${bucket}:${path}`, {
              bucket,
              contentType: opts?.contentType || "application/octet-stream",
              bytes: body?.byteLength || 0,
            });
            return { data: { path }, error: null };
          },
          getPublicUrl(path: string) {
            return {
              data: {
                publicUrl: `https://project.supabase.co/storage/v1/object/public/${bucket}/${path}`,
              },
            };
          },
        };
      },
    },
    from(table: string) {
      const storeMap: Record<string, Array<Record<string, any>>> = {
        chat_messages: messages,
        chat_threads: threads,
        leads_crm: leads,
      };
      const rows = storeMap[table] || [];
      const eqFilters: Array<[string, any]> = [];
      let patchData: Record<string, any> | null = null;

      const execSelect = () =>
        rows.filter((r) => eqFilters.every(([col, val]) => r[col] === val));

      const chain: any = {
        select() {
          return chain;
        },
        update(patch: Record<string, any>) {
          patchData = patch;
          return chain;
        },
        eq(col: string, val: any) {
          eqFilters.push([col, val]);
          return chain;
        },
        async maybeSingle() {
          const filtered = execSelect();
          if (patchData) {
            for (const row of filtered) Object.assign(row, patchData);
            return { data: filtered[0] || null, error: null };
          }
          return { data: filtered[0] || null, error: null };
        },
        then(resolve: any, reject?: any) {
          try {
            const filtered = execSelect();
            if (patchData) {
              for (const row of filtered) Object.assign(row, patchData);
            }
            return Promise.resolve({ data: filtered, error: null }).then(resolve, reject);
          } catch (err) {
            return Promise.reject(err).then(resolve, reject);
          }
        },
      };
      return chain;
    },
  };
  return db;
}

describe("Omnichannel WhatsApp + Instagram Direct + Mídia + Voz + IA SDR E2E", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockVaultKeys.clear();
  });

  describe("1. Identidade de Contatos, Anti-Sobrescrita e Foto Permanente", () => {
    it("protege nome travado/manual e CRM contra sobrescrita por pushName curto ou emojis", () => {
      expect(
        chooseCanonicalContactDisplayName({
          manualLockedName: "Mariana Silva (VIP)",
          nameLockedByStaff: true,
          crmFullName: "Mariana Oliveira",
          existingDisplayName: "Mariana Silva",
          incomingVerifiedName: "Loja X",
          incomingPushName: "Mari",
          fallbackLabel: "+5549999998888",
        }),
      ).toBe("Mariana Silva (VIP)");

      expect(
        chooseCanonicalContactDisplayName({
          existingDisplayName: "Carlos Eduardo Souza",
          incomingPushName: "Carlos",
          fallbackLabel: "+5549999998888",
        }),
      ).toBe("Carlos Eduardo Souza");

      expect(
        chooseCanonicalContactDisplayName({
          existingDisplayName: "Contato WhatsApp #1234",
          incomingPushName: "Fernanda Costa",
          fallbackLabel: "+5549999991234",
        }),
      ).toBe("Fernanda Costa");
    });

    it("persiste foto efêmera do WhatsApp/Instagram para bucket avatars e bloqueia SSRF", async () => {
      expect(isEphemeralProviderAvatarUrl("https://pps.whatsapp.net/v/t61.24694-24/abc?oe=123")).toBe(true);
      expect(isEphemeralProviderAvatarUrl("https://scontent.cdninstagram.com/v/t51.2885-19/xyz")).toBe(true);
      expect(isEphemeralProviderAvatarUrl("https://proj.supabase.co/storage/v1/object/public/avatars/store-contacts/a.jpg")).toBe(false);

      const db = createInMemoryMediaDb();
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(new Uint8Array(128).fill(7), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        }),
      );
      vi.stubGlobal("fetch", fetchMock);

      const permanentUrl = await persistRemoteAvatarToStorage(db, {
        storeId: "11111111-1111-4111-8111-111111111111",
        identityKey: "+5549999001122",
        remoteUrl: "https://pps.whatsapp.net/v/t61.24694-24/foto.jpg",
      });
      expect(permanentUrl).toContain("/storage/v1/object/public/avatars/store-contacts/");
      expect(db.__uploadedFiles.size).toBe(1);

      const ssrfBlocked = await persistRemoteAvatarToStorage(db, {
        storeId: "11111111-1111-4111-8111-111111111111",
        identityKey: "+5549999001122",
        remoteUrl: "https://127.0.0.1/internal.jpg",
      });
      expect(ssrfBlocked).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe("2. Normalização Completa de Payloads WhatsApp (vCard, Localização, Citação, Reação e Edição)", () => {
    it("extrai contatos vCard, localização GPS, mensagem citada, reações e edições in-place", () => {
      const unwrapped = {
        contactMessage: {
          displayName: "João Guia Turístico",
          vcard: "BEGIN:VCARD\nVERSION:3.0\nFN:João Guia\nTEL;type=CELL;waid=554999887766:+55 49 9988-7766\nEND:VCARD",
        },
        locationMessage: {
          degreesLatitude: -26.7278,
          degreesLongitude: -53.5162,
          name: "Agência Centro",
          address: "Rua Santos Dumont, 120",
        },
        extendedTextMessage: {
          text: "Fechado para o dia 15",
          contextInfo: {
            stanzaId: "wamid-original-01",
            participant: "554999112233@s.whatsapp.net",
            quotedMessage: { conversation: "Tem vaga para o dia 15?" },
          },
        },
      };

      const vcards = extractStructuredVCardContacts(unwrapped);
      expect(vcards).toHaveLength(1);
      expect(vcards[0].displayName).toBe("João Guia");
      expect(vcards[0].phones[0]).toMatch(/^\+55499/);

      const loc = extractStructuredLocation(unwrapped);
      expect(loc).toMatchObject({
        latitude: -26.7278,
        longitude: -53.5162,
        name: "Agência Centro",
      });
      expect(loc?.mapsUrl).toContain("maps.google.com/?q=-26.7278,-53.5162");

      const quoted = extractQuotedMessageContext(unwrapped);
      expect(quoted).toEqual({
        quotedMessageId: "wamid-original-01",
        quotedParticipant: "554999112233@s.whatsapp.net",
        quotedText: "Tem vaga para o dia 15?",
      });

      const rx = extractReactionEvent(
        { messageTimestamp: 1730000000 },
        { reactionMessage: { key: { id: "msg-target-1", fromMe: false }, text: "👍" } },
      );
      expect(rx).toMatchObject({
        targetExternalMessageId: "msg-target-1",
        emoji: "👍",
      });

      const edited = extractEditedMessageEvent({
        message: {
          protocolMessage: {
            type: 14,
            key: { id: "msg-target-2" },
            editedMessage: { conversation: "Texto corrigido agora" },
          },
        },
      });
      expect(edited).toMatchObject({
        targetExternalMessageId: "msg-target-2",
        editedText: "Texto corrigido agora",
      });
    });

    it("normaliza webhook Evolution com localização preservada para exibição no chat", () => {
      const normalized = normalizeUnofficialIncomingMessage(
        "evolution_api",
        { event: "messages.upsert" },
        {
          key: { id: "evo-loc-1", remoteJid: "554999881122@s.whatsapp.net", fromMe: false },
          pushName: "Lucas Andrade",
          messageTimestamp: 1730001000,
          message: {
            locationMessage: {
              degreesLatitude: -27.5954,
              degreesLongitude: -48.548,
              name: "Hotel Beira Mar",
            },
          },
        },
      );

      expect(normalized?.messageType).toBe("location");
      expect(normalized?.payload?.location).toMatchObject({
        latitude: -27.5954,
        longitude: -48.548,
        name: "Hotel Beira Mar",
      });
      expect(normalized?.text).toContain("Localização");
    });
  });

  describe("3. Adapters Outbound & Disparo Omnichannel (WhatsApp PTT + Instagram Direct)", () => {
    it("envia nota de voz autônoma via Evolution sendWhatsAppAudio com delay humano e Instagram via Graph API v21", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ key: { id: "evo-ptt-10" } }), { status: 201 }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ message_id: "ig-msg-77" }), { status: 200 }),
        );
      vi.stubGlobal("fetch", fetchMock);

      const evoInst: OutboundInstance = {
        id: "inst-evo-1",
        store_id: "store-1",
        provider: "evolution_api",
        instance_key: "comercial",
        external_instance_id: null,
        phone_number_id: null,
        public_config: {},
        secret_payload_encrypted: JSON.stringify({
          api_key: "evo-secret",
          base_url: "https://evo.waesy.test",
        }),
      };

      const pttRes = await sendWithWhatsAppAdapter(evoInst, {
        recipientPhone: "+554999881122",
        messageType: "audio",
        payload: {
          media_url: "https://cdn.waesy.test/voice.ogg",
          voice_note: true,
          ptt: true,
          encoding: true,
          recording_delay_ms: 2100,
        },
      });
      expect(pttRes.externalMessageId).toBe("evo-ptt-10");
      expect(fetchMock.mock.calls[0][0]).toBe("https://evo.waesy.test/message/sendWhatsAppAudio/comercial");
      expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
        number: "554999881122",
        audio: "https://cdn.waesy.test/voice.ogg",
        encoding: true,
        delay: 2100,
      });

      const igInst: OutboundInstance = {
        id: "inst-ig-1",
        store_id: "store-1",
        provider: "instagram_graph_api",
        instance_key: "ig_main",
        external_instance_id: "1784140000123",
        phone_number_id: null,
        public_config: {},
        secret_payload_encrypted: JSON.stringify({
          page_access_token: "ig-token-xyz",
        }),
      };

      const igRes = await sendWithWhatsAppAdapter(igInst, {
        recipientPhone: "ig:9988776655",
        messageType: "text",
        payload: {
          text: "Oi! Qual opção prefere?",
          buttons: [{ id: "opt1", title: "Ver valores" }],
        },
      });
      expect(igRes.externalMessageId).toBe("ig-msg-77");
      expect(fetchMock.mock.calls[1][0]).toBe("https://graph.facebook.com/v21.0/1784140000123/messages");
      expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({
        recipient: { id: "9988776655" },
        messaging_type: "RESPONSE",
        message: {
          text: "Oi! Qual opção prefere?",
          quick_replies: [{ content_type: "text", title: "Ver valores", payload: "opt1" }],
        },
      });
    });

    it("gera dispatch spec com voice_note=true para áudios de painel sem fileName", () => {
      const spec = buildOutboxDispatchSpecFromStaffMessage(
        {
          message: "[Áudio]",
          message_type: "audio",
          attachments: ["https://cdn.waesy.test/mic.ogg"],
          payload: { is_ptt: true, channel: "whatsapp" },
        },
        "msg-uuid-1",
      );
      expect(spec.messageType).toBe("audio");
      expect(spec.payload).toMatchObject({
        media_url: "https://cdn.waesy.test/mic.ogg",
        voice_note: true,
        encoding: true,
        chat_message_id: "msg-uuid-1",
      });
    });
  });

  describe("4. Transcrição com Failover (Groq -> OpenAI) & Voz IA Humana PT-BR", () => {
    it("faz failover automático do Groq HTTP 429 para OpenAI Whisper e indexa no lead", async () => {
      mockVaultKeys.set("groq", [{ rawKey: "groq-key-1" }]);
      mockVaultKeys.set("openai", [{ rawKey: "openai-key-1" }]);

      const db = createInMemoryMediaDb();
      const threadId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
      const storeId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
      const messageId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
      const leadId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

      db.__threads.push({
        id: threadId,
        store_id: storeId,
        lead_id: leadId,
        metadata: {},
      });
      db.__leads.push({
        id: leadId,
        store_id: storeId,
        custom_fields: {},
      });
      db.__messages.push({
        id: messageId,
        thread_id: threadId,
        message: "[Áudio]",
        message_type: "audio",
        attachments: [`data:audio/ogg;base64,${Buffer.from("OggS-fake-audio-payload-for-test-123456").toString("base64")}`],
        payload: {},
      });

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response("rate_limit", { status: 429 }))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ text: "Quero cotação para Maceió em julho com minha família." }), {
            status: 200,
          }),
        );
      vi.stubGlobal("fetch", fetchMock);

      const stt = await transcribeAudioMediaServer({
        db,
        storeId,
        threadId,
        messageId,
      });

      expect(stt.ok).toBe(true);
      expect(stt.provider).toBe("openai");
      expect(stt.transcript).toBe("Quero cotação para Maceió em julho com minha família.");
      expect(db.__messages[0].payload.transcript).toBe("Quero cotação para Maceió em julho com minha família.");
      expect(db.__threads[0].metadata.last_audio_transcript).toContain("Maceió");
      expect(db.__leads[0].custom_fields.audio_transcripts).toHaveLength(1);
    });

    it("decide corretamente resposta em voz contextual e sintetiza via ElevenLabs OGG/Opus + fallback OpenAI gpt-4o-mini-tts", async () => {
      expect(
        shouldReplyWithContextualVoiceNote({
          voiceRepliesEnabled: true,
          voiceReplyPolicy: "mirror_customer_audio",
          customerSentAudio: true,
          replyText: "Perfeito, João! Já separei duas opções boas pra julho e te explico certinho.",
        }),
      ).toBe(true);

      expect(
        shouldReplyWithContextualVoiceNote({
          voiceRepliesEnabled: true,
          voiceReplyPolicy: "always_short",
          customerSentAudio: false,
          replyText: "Acesse o link https://waesy.com.br/proposta/123 e pague no PIX.",
        }),
      ).toBe(false);

      expect(cleanTextForNaturalPtBrSpeech("Veja **valores** a partir de R$ 2.500,00 https://waesy.com")).toBe(
        "Veja valores a partir de 2.500 reais",
      );

      mockVaultKeys.set("elevenlabs", [{ rawKey: "el-key-1" }]);
      mockVaultKeys.set("openai", [{ rawKey: "oai-key-1" }]);

      const elAudio = new Uint8Array(96).fill(3);
      const oaiAudio = new Uint8Array(80).fill(5);

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response(elAudio, { status: 200 }))
        .mockResolvedValueOnce(new Response("el_err", { status: 503 }))
        .mockResolvedValueOnce(new Response(oaiAudio, { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);

      const synthEl = await synthesizeHumanPtBrVoiceServer({
        text: "Oi! Tudo certo, vou verificar a disponibilidade pra você agora.",
        gender: "female",
        accent: "neutro",
      });
      expect(synthEl.providerUsed).toBe("elevenlabs");
      expect(synthEl.mimeType).toBe("audio/ogg; codecs=opus");

      const synthFallback = await synthesizeHumanPtBrVoiceServer({
        text: "Oi! Já confirmei os horários disponíveis amanhã.",
        gender: "male",
        accent: "paulista",
      });
      expect(synthFallback.providerUsed).toBe("openai");
      expect(synthFallback.mimeType).toBe("audio/ogg; codecs=opus");
      expect(String(fetchMock.mock.calls[2][0])).toBe("https://api.openai.com/v1/audio/speech");
    });
  });

  describe("5. IA SDR Multi-Nicho, Anti-AI-Smell & Bypass Inteligente de Pré-Atendimento", () => {
    it("remove vícios robóticos de IA e normaliza negrito nativo para WhatsApp", () => {
      const raw =
        "Olá! Espero que este mensagem o encontre bem. Como posso ajudar hoje?\n\nTemos **Gramado** saindo dia 10!\n\nEstou à disposição para ajudar no que precisar!!";
      const cleaned = sanitizeAiSmellFromWhatsAppReply(raw);
      expect(cleaned).not.toMatch(/espero que|fico à disposição|estou à disposição/i);
      expect(cleaned).toContain("*Gramado*");
      expect(cleaned).not.toContain("**Gramado**");
      expect(cleaned).not.toContain("!!");
    });

    it("detecta intenções multi-nicho, mapeia skills padrão e aciona bypass de URA apenas em demanda concreta", () => {
      expect(detectInboundIntent("Quero cotar pacotes para Cancún em outubro para 2 adultos").intent).toBe("quote_request");
      expect(detectInboundIntent("Qual o valor do aluguel do apartamento de 2 quartos?").intent).toBe("quote_request");
      expect(detectInboundIntent("Quero agendar uma consulta médica ou exame").intent).toBe("quote_request");
      expect(detectInboundIntent("Preciso da segunda via do boleto ou chave pix da fatura").intent).toBe("financial_query");
      expect(detectInboundIntent("Deu erro e defeito no pedido, preciso de suporte e garantia").intent).toBe("support_issue");
      expect(detectInboundIntent("Quero falar com um atendente humano por favor").intent).toBe("human_handoff");

      expect(resolveDefaultSkillSlugForNiche("real_estate")).toBe("asset_Broker_qualificacao");
      expect(resolveDefaultSkillSlugForNiche("healthcare")).toBe("agenda_concierge_clinico");
      expect(resolveDefaultSkillSlugForNiche("tourism")).toBe("turis_sondagem_4as");

      expect(isConcreteDetailedCustomerDemand("oi")).toBe(false);
      expect(isConcreteDetailedCustomerDemand("Bom dia, tudo bem?")).toBe(false);
      expect(
        isConcreteDetailedCustomerDemand("Oi, quero saber o preço de pacotes para Porto Seguro em dezembro para 2 pessoas"),
      ).toBe(true);
    });
  });

  describe("6. Paridade Canônica de Reações & Schema Persistente de Automação IA", () => {
    it("unifica reações de WhatsApp/Instagram em array canônico migrando mapas legados e removendo ao desreagir", () => {
      const legacyMap = {
        "5549999990001": { emoji: "❤️", from_me: false, at: "2026-11-30T10:00:00.000Z" },
      };
      const added = mergeOmnichannelReactionArray(legacyMap, {
        actor: "staff",
        emoji: "👍",
        fromMe: true,
        at: "2026-11-30T10:05:00.000Z",
      });
      expect(added).toEqual([
        { actor: "5549999990001", emoji: "❤️", from_me: false, at: "2026-11-30T10:00:00.000Z" },
        { actor: "staff", emoji: "👍", from_me: true, at: "2026-11-30T10:05:00.000Z" },
      ]);

      const unreact = mergeOmnichannelReactionArray(added, {
        actor: "5549999990001",
        emoji: "",
        fromMe: false,
        at: "2026-11-30T10:06:00.000Z",
      });
      expect(unreact).toEqual([
        { actor: "staff", emoji: "👍", from_me: true, at: "2026-11-30T10:05:00.000Z" },
      ]);
    });

    it("preserva voice_reply_policy, voice_gender, voice_accent, burst_debounce_ms e smart_ura_bypass no schema BFF", () => {
      const parsed = storeAiAutomationConfigSchema.parse({
        mode: "autonomous",
        enabled_agents: ["turis_sondagem_4as"],
        burst_debounce_ms: 4000,
        smart_ura_bypass: false,
        voice_replies_enabled: true,
        voice_reply_policy: "always_short",
        voice_gender: "male",
        voice_accent: "sulista",
      });
      expect(parsed.burst_debounce_ms).toBe(4000);
      expect(parsed.smart_ura_bypass).toBe(false);
      expect(parsed.voice_reply_policy).toBe("always_short");
      expect(parsed.voice_gender).toBe("male");
      expect(parsed.voice_accent).toBe("sulista");
    });
  });
});
