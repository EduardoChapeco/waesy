# SPEC-20261129: Remediação e Evolução End-to-End de WhatsApp, Instagram Direct, Contatos/Avatares, Mídias, Voz IA (STT/TTS) e IA SDR Multinicho

## 1. Escopo e Objetivo
Revisar, corrigir e evoluir de ponta a ponta toda a pilha de mensageria omnichannel (WhatsApp Evolution API, Meta Cloud API, WaSenderAPI e Instagram Direct via Meta Graph API), garantindo:
1. Sincronização fiel de contatos (nome sem sobrescrita indevida, telefone canônico E.164, resolução de `@lid`, extração de `vCard` e localização, e persistência permanente de foto de perfil de WhatsApp e Instagram no Supabase Storage sem expiração de CDN).
2. Persistência integral e idempotente de conversas e mensagens (incluindo citações `quotedMessage`, reações `reactionMessage`, edições in-place `editedMessage`, revogações auditáveis, backfill paginado progressivo e disparo imediato do worker `whatsapp_outbox` com preservação de `attachments` e `origin`).
3. Importação e envio completo de mídias (áudios PTT, imagens, vídeos, PDFs, documentos e figurinhas) nos provedores Evolution, Meta Cloud API, WaSender e Instagram Direct.
4. Transcrição automática de áudios (STT com failover `Groq Whisper -> OpenAI Whisper -> Gemini`), extração automática de imagens e PDFs/documentos no inbound antes do turno da IA SDR, e síntese de voz natural (TTS via `ElevenLabs Multilingual v2` + `OpenAI gpt-4o-mini-tts` / `tts-1` em `audio/ogg; codecs=opus` como nota de voz nativa PTT + gravador rápido no composer).
5. Inteligência profunda de IA SDR multinicho, pré-atendimento adaptativo (pula URA quando a intenção já está clara), debounce de rajada com janela deslizante sensível a eventos `composing`/`recording`, atualização contínua do card no Kanban CRM e erradicação de vícios robóticos de IA.

## 2. Requisitos Estruturados (Sintaxe EARS)

### EARS-CONT-01 — Persistência Permanente de Fotos de Contatos (WhatsApp & Instagram)
- **QUANDO** uma mensagem ou sincronização trouxer um contato de WhatsApp ou Instagram sem foto local válida (ou com sincronização > 7 dias), **O SISTEMA DEVE** buscar a foto no provedor (`fetchProfilePictureUrl` na Evolution ou `profile_pic` na Meta Graph API), baixar os bytes com validação MIME/tamanho e persistir no bucket `avatars` (`store-contacts/{store_id}/{identity_key}.{ext}`), sincronizando a URL permanente em `whatsapp_contact_identities.avatar_url`, `chat_threads.metadata.avatar_url`, `customers_crm.avatar_url` e `leads_crm`.

### EARS-CONT-02 — Hierarquia Anti-Sobrescrita de Nome, Resolução `@lid` e Cartões `vCard`
- **ENQUANTO** um contato possuir nome curado pela equipe (`name_locked_by_staff = true` ou `customer_profile_override.full_name` ou cadastro nominal em `customers_crm`), **O SISTEMA NÃO DEVE** sobrescrever `display_name` ou `guest_name` com `pushName` cru do aparelho.
- **QUANDO** um evento chegar apenas com JID `@lid` sem telefone, **O SISTEMA DEVE** consultar `/chat/findContacts` para resolver o telefone E.164 real e fundir eventuais threads órfãs.
- **QUANDO** uma mensagem `contactMessage`/`contactsArrayMessage` (`vCard`) ou `locationMessage` for recebida, **O SISTEMA DEVE** extrair nome, telefone(s) e coordenadas estruturadas em `payload.contacts` / `payload.location` e exibir resumo legível na mensagem.

### EARS-IG-01 — Canal Nativo Instagram Direct (Omnichannel Inbox)
- **QUANDO** a Meta enviar eventos `object = "instagram"` para `/api/webhooks/instagram` com assinatura HMAC-SHA256 válida, **O SISTEMA DEVE** resolver a loja vinculada (`instagram_business_account_id` / `page_id`), buscar nome, `@username` e `profile_pic` do remetente, hidratar mídias (imagem, áudio, vídeo, story reply/mention) para `chat-media-private`, persistir em `chat_threads` (`context_type = 'instagram'`) e `chat_messages` (`channel = 'instagram'`), transcrever áudios e acionar fluxos/IA SDR e envio outbound via `instagram_graph_api`.

### EARS-PERSIST-01 — Disparo Imediato da Outbox, Preservação de Anexos/Origem e Fidelidade de Eventos
- **QUANDO** fluxos automatizados ou a IA SDR enfileirarem respostas em `whatsapp_outbox`, **O SISTEMA DEVE** disparar `runWhatsAppOutboxWorker` assincronamente para entrega imediata dos itens elegíveis, preservando `attachments`, `payload.media`, `payload.transcript` e `payload.origin` ao registrar em `chat_messages`.
- **QUANDO** chegarem eventos de resposta citada (`quotedMessage`), reação (`reactionMessage`) ou edição (`editedMessage`), **O SISTEMA DEVE** vincular a citação, atualizar `payload.reactions` na mensagem alvo sem criar bolha fantasma e atualizar o texto editado com histórico `edited_at`.

### EARS-VOICE-01 — STT com Failover, Leitura Automática de Imagens/PDFs e Voz IA PTT Natural
- **SE** o provedor primário de transcrição (`Groq Whisper`) falhar ou retornar rate limit, **ENTÃO O SISTEMA DEVE** executar failover imediato para `OpenAI Whisper` e, em seguida, `Gemini Audio`.
- **QUANDO** o cliente enviar imagem ou PDF/documento em conversa ativa com IA SDR, **O SISTEMA DEVE** extrair o conteúdo visual/textual automaticamente antes do turno do orquestrador (incluindo extração real de texto de PDFs).
- **QUANDO** um áudio IA for sintetizado ou despachado (manual ou autônomo), **O SISTEMA DEVE** priorizar `ElevenLabs Multilingual v2` (quando chave ativa no Pool/Cofre) com fallback para `OpenAI gpt-4o-mini-tts` / `tts-1` sem injeção artificial de gírias por regex, gravar `voice_note: true`, `ptt: true`, `recording_delay_ms` e MIME `audio/ogg; codecs=opus`, e decidir entre áudio vs texto de forma contextual (áudio curto quando o cliente envia áudio; texto limpo para preços, datas, listas e links).

### EARS-SDR-01 — IA SDR Multinicho Humana, Debounce Deslizante e Auto-CRM
- **ENQUANTO** o cliente estiver enviando mensagens em sequência ou em estado `composing`/`recording` recente, **O SISTEMA DEVE** aguardar janela deslizante compartilhada no banco (`chat_threads.metadata.last_inbound_burst_at` / `client_composing_until`) antes de consolidar o turno único da IA.
- **QUANDO** a IA SDR responder em qualquer nicho, **O SISTEMA DEVE** rotear intenções e ferramentas de forma agnóstica ao nicho ativo (busca filtrada de catálogo, classificados por bairro/preço/quartos/ano, agenda livre de serviços, pacotes/GDS), atualizar continuamente o lead no Kanban (`leads_crm`) e sanitizar vícios robóticos de IA para escrita humana direta de WhatsApp.

## 3. Invariantes e Evidências de Aceite
- Preservação 100% multi-tenant (`store_id` + RLS) e zero segredos expostos no cliente.
- Zero uso de `!important`, cores literais ou classes arbitrárias (`node scripts/design-lint.mjs --ratchet` PASS).
- `npm run typecheck` com Exit Code 0, suíte Vitest E2E aprovada e `npm run build` gerando worker dentro do orçamento Cloudflare Pages (`< 24,5 MB`).
