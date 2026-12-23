import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { formatMoney } from "@/lib/money";

export interface StoreWhatsAppStatusDTO {
  isConfigured: boolean;
  isConnected: boolean;
  isModuleEnabled: boolean;
  status?: string | null;
  provider?: string;
  displayName?: string;
  phoneNumber?: string | null;
  instanceId?: string;
  reason?: string | null;
}

export const checkStoreWhatsAppStatus = createServerFn({ method: "GET" }).handler(
  async (): Promise<StoreWhatsAppStatusDTO> => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "support"]);

    const db = getServerClient();
    const { requireStoreModuleAccess } = await import("@/lib/auth-guards.server");
    const { getStoreConnectedWhatsAppInstance } = await import(
      "@/lib/whatsapp/whatsapp-connection-ssot.server"
    );

    let isModuleEnabled = true;
    let moduleBlockReason: string | null = null;
    try {
      await requireStoreModuleAccess("module_omnichannel_whatsapp", identity.store_id, {
        db,
        identity,
      });
    } catch (modErr: any) {
      isModuleEnabled = false;
      moduleBlockReason = modErr?.message || "Módulo Atendimento & WhatsApp não está ativo nesta empresa.";
    }

    if (!isModuleEnabled) {
      return {
        isConfigured: false,
        isConnected: false,
        isModuleEnabled: false,
        status: "module_disabled",
        reason: moduleBlockReason,
      };
    }

    const resolution = await getStoreConnectedWhatsAppInstance(db, identity.store_id);
    if (resolution.connected && resolution.instance?.id) {
      return {
        isConfigured: true,
        isConnected: true,
        isModuleEnabled: true,
        status: resolution.status || "connected",
        provider: resolution.instance.provider || undefined,
        displayName: resolution.instance.display_name || undefined,
        phoneNumber: resolution.instance.display_phone_number || null,
        instanceId: resolution.instance.id,
        reason: null,
      };
    }

    return {
      isConfigured: false,
      isConnected: false,
      isModuleEnabled: true,
      status: resolution.status || "disconnected",
      reason: resolution.reason,
    };
  }
);

export const dispatchDocumentSchema = z.object({
  documentType: z.enum(["budget", "invoice", "receipt", "contract", "voucher"]),
  documentId: z.string().min(1, "ID do documento obrigatório"),
  documentCode: z.string().min(1, "Código do documento obrigatório"),
  documentTitle: z.string().min(1, "Título do documento obrigatório"),
  recipientPhone: z.string().min(8, "Telefone do destinatário obrigatório"),
  recipientName: z.string().min(1, "Nome do destinatário obrigatório"),
  documentUrl: z.string().url("URL do documento inválida"),
  totalCents: z.number().int().nonnegative().optional(),
});

export type DispatchDocumentInput = z.infer<typeof dispatchDocumentSchema>;

export interface DispatchDocumentResult {
  dispatched: boolean;
  queued?: boolean;
  reason?: string;
  outboxId?: string;
  provider?: string;
  messageText?: string;
}

export const dispatchDocumentViaStoreWhatsApp = createServerFn({ method: "POST" })
  .validator(dispatchDocumentSchema)
  .handler(async ({ data }): Promise<DispatchDocumentResult> => {
    const {
      documentType,
      documentId,
      documentCode,
      documentTitle,
      recipientPhone,
      recipientName,
      documentUrl,
      totalCents,
    } = data;

    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller"]);

    const cleanDigits = recipientPhone.replace(/\D/g, "");
    if (cleanDigits.length < 10) {
      return {
        dispatched: false,
        reason: "Telefone do destinatário deve possuir DDD e ao menos 10 dígitos.",
      };
    }

    // Normaliza telefone para formato internacional E.164 (se Brasil e sem 55, prefixa)
    const normalizedPhone =
      cleanDigits.startsWith("55") && cleanDigits.length >= 12
        ? `+${cleanDigits}`
        : cleanDigits.length <= 11
        ? `+55${cleanDigits}`
        : `+${cleanDigits}`;

    const db = getServerClient();

    // 0. Valida módulo Atendimento & WhatsApp ativo na empresa
    const { requireStoreModuleAccess } = await import("@/lib/auth-guards.server");
    const { getStoreConnectedWhatsAppInstance } = await import(
      "@/lib/whatsapp/whatsapp-connection-ssot.server"
    );
    try {
      await requireStoreModuleAccess("module_omnichannel_whatsapp", identity.store_id, {
        db,
        identity,
      });
    } catch (modErr: any) {
      return {
        dispatched: false,
        reason: modErr?.message || "Módulo Atendimento & WhatsApp não está ativo nesta empresa.",
      };
    }

    // 1. Verifica instância REALMENTE conectada (is_active = true && status = 'connected')
    const waResolution = await getStoreConnectedWhatsAppInstance(db, identity.store_id);
    const instance = waResolution.instance;

    if (!waResolution.connected || !instance?.id) {
      return {
        dispatched: false,
        reason:
          waResolution.reason ||
          "Nenhuma instância de WhatsApp conectada para este estabelecimento. Conecte em Atendimento > Canais WhatsApp.",
      };
    }

    // 2. Monta mensagem humanizada e segura conforme tipo de documento
    const docLabels: Record<typeof documentType, string> = {
      budget: "orçamento comercial",
      invoice: "fatura de cobrança",
      receipt: "recibo de quitação",
      contract: "contrato de prestação de serviços",
      voucher: "voucher oficial de embarque",
    };

    const label = docLabels[documentType] || "documento";
    const valueStr = totalCents !== undefined && totalCents > 0 ? ` no valor de ${formatMoney(totalCents)}` : "";

    const messageText = `Olá ${recipientName}! Segue o link seguro para visualizar o seu ${label} ${documentCode}${valueStr}:\n\n${documentUrl}\n\nQualquer dúvida, estamos à total disposição!`;

    // 3. Resolve conversa existente (se houver) e enfileira de forma idempotente (janela de 2 min contra duplo clique)
    const { buildCanonicalPhoneVariants, canonicalizeWhatsAppPhoneE164 } = await import(
      "@/lib/whatsapp-canonical-phone"
    );
    const canonicalRecipient = canonicalizeWhatsAppPhoneE164(normalizedPhone) || normalizedPhone;
    const phoneVariants = buildCanonicalPhoneVariants(canonicalRecipient);
    let resolvedThreadId: string | null = null;
    if (phoneVariants.length > 0) {
      const { isThreadMergedDuplicate, pickCanonicalKeeperThread } = await import(
        "@/lib/whatsapp-thread-dedupe"
      );
      const { data: candidateThreads } = await db
        .from("chat_threads")
        .select("id, status, metadata, created_at, last_message_at, updated_at, customer_id, lead_id")
        .eq("store_id", identity.store_id)
        .eq("context_type", "whatsapp")
        .neq("status", "archived")
        .in("primary_phone_e164", phoneVariants)
        .order("updated_at", { ascending: false })
        .limit(10);
      const activeThreads = (candidateThreads || []).filter(
        (candidate: any) => !isThreadMergedDuplicate(candidate),
      );
      const keeper =
        activeThreads.length >= 2
          ? pickCanonicalKeeperThread(activeThreads)
          : activeThreads[0] || null;
      resolvedThreadId = keeper?.id || null;
    }

    const dedupBucket = Math.floor(Date.now() / 120_000);
    const idempotencyKey = `doc-dispatch:${documentType}:${documentId}:${canonicalRecipient}:${dedupBucket}`;

    const { data: outboxRow, error: outboxErr } = await db
      .from("whatsapp_outbox")
      .upsert(
        {
          store_id: identity.store_id,
          thread_id: resolvedThreadId,
          channel_instance_id: instance.id,
          provider: instance.provider,
          idempotency_key: idempotencyKey,
          recipient_phone: normalizedPhone,
          message_type: "text",
          payload: {
            text: messageText,
            document_type: documentType,
            document_id: documentId,
            document_code: documentCode,
            document_title: documentTitle,
            document_url: documentUrl,
            total_cents: totalCents || 0,
          },
          status: "pending",
          attempts: 0,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "store_id,idempotency_key" }
      )
      .select("id, status, provider")
      .single();

    if (outboxErr || !outboxRow?.id) {
      return {
        dispatched: false,
        reason: `Falha ao enfileirar mensagem no WhatsApp Outbox: ${outboxErr?.message || "Erro desconhecido"}`,
      };
    }

    // Disparo imediato do worker com verificação honesta do resultado
    let workerErrorMsg: string | null = null;
    try {
      const { runWhatsAppOutboxWorker } = await import("./whatsapp-outbox.worker");
      await runWhatsAppOutboxWorker({ batchSize: 5 });
    } catch (wErr: any) {
      workerErrorMsg = wErr?.message || "Falha ao executar fila de envio WhatsApp.";
      console.warn("[whatsapp-messaging] Disparo imediato do outbox falhou:", wErr);
    }

    const { data: outboxAfter } = await db
      .from("whatsapp_outbox")
      .select("status, last_error_message")
      .eq("id", outboxRow.id)
      .maybeSingle();

    const finalStatus = String(outboxAfter?.status || outboxRow.status || "pending").toLowerCase();
    if (finalStatus === "failed" || finalStatus === "dead_letter") {
      return {
        dispatched: false,
        queued: false,
        outboxId: outboxRow.id,
        provider: outboxRow.provider,
        reason:
          outboxAfter?.last_error_message ||
          workerErrorMsg ||
          "O provedor WhatsApp rejeitou o envio do documento.",
      };
    }

    if (
      (finalStatus === "accepted" || finalStatus === "sent" || finalStatus === "pending" || finalStatus === "processing") &&
      (documentType === "budget" || documentType === "contract")
    ) {
      const { syncLeadProposalSentOutbound } = await import("@/lib/ai/proposal-detection");
      void syncLeadProposalSentOutbound(db, {
        storeId: identity.store_id,
        threadId: resolvedThreadId,
        messageText,
        messageType: "document",
        fileName: documentTitle || documentCode,
        mediaUrl: documentUrl,
      }).catch(() => null);
    }

    return {
      dispatched: finalStatus === "accepted" || finalStatus === "sent",
      queued: finalStatus === "pending" || finalStatus === "processing",
      outboxId: outboxRow.id,
      provider: outboxRow.provider,
      messageText,
      reason:
        finalStatus === "pending" && workerErrorMsg
          ? `Documento enfileirado para nova tentativa: ${workerErrorMsg}`
          : undefined,
    };
  });
