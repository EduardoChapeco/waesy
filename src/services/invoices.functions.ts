/**
 * invoices.functions.ts — BFF para Gestão de Faturas da Loja com a Plataforma Waesy
 * Padrão BigTech | Zero Mocks | Isolamento Multi-Tenant Rigoroso
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";

export interface StoreInvoiceDTO {
  id: string;
  store_id: string;
  description: string;
  amount_cents: number;
  due_date: string | null;
  status: "pending" | "paid" | "overdue" | "cancelled";
  paid_at: string | null;
  receipt_url: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  // Campos calculados em tempo de execução
  is_overdue: boolean;
  days_overdue: number;
  fine_cents: number;
  interest_cents: number;
  total_payable_cents: number;
}

/**
 * 1. Listar faturas da loja atual da sessão
 */
export const getStoreInvoicesList = createServerFn({ method: "GET" }).handler(
  async (): Promise<StoreInvoiceDTO[]> => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"]);
    const storeId = identity.store_id;

    const db = getServerClient();
    const { data, error } = await db
      .from("platform_invoices")
      .select("*")
      .eq("store_id", storeId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("[invoices.functions] Erro ao listar faturas da loja:", error);
      throw new Error("Não foi possível carregar as faturas: " + error.message);
    }

    const now = new Date();

    return (data || []).map((inv: any) => {
      const isPaid = inv.status === "paid";
      const isCancelled = inv.status === "cancelled" || inv.status === "canceled";
      const dueDate = inv.due_date ? new Date(inv.due_date) : null;
      let daysOverdue = 0;
      let fineCents = 0;
      let interestCents = 0;
      let totalPayableCents = isCancelled ? 0 : inv.amount_cents || 0;
      let isOverdue = false;

      if (!isPaid && !isCancelled && (inv.status === "overdue" || (dueDate && now.getTime() > dueDate.getTime()))) {
        const diffMs = dueDate ? Math.max(0, now.getTime() - dueDate.getTime()) : 0;
        daysOverdue = Math.max(1, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
        isOverdue = true;
        // Multa padrão brasileira de 2%
        fineCents = Math.round((inv.amount_cents || 0) * 0.02);
        // Juros pro-rata de 1% ao mês (0,033% ao dia)
        const dailyRate = 0.01 / 30;
        interestCents = Math.round((inv.amount_cents || 0) * dailyRate * daysOverdue);
        totalPayableCents = (inv.amount_cents || 0) + fineCents + interestCents;
      }

      return {
        id: inv.id,
        store_id: inv.store_id,
        description: inv.description,
        amount_cents: inv.amount_cents,
        due_date: inv.due_date,
        status: inv.status,
        paid_at: inv.paid_at,
        receipt_url: inv.receipt_url,
        notes: inv.notes,
        created_at: inv.created_at,
        updated_at: inv.updated_at,
        is_overdue: isOverdue,
        days_overdue: daysOverdue,
        fine_cents: fineCents,
        interest_cents: interestCents,
        total_payable_cents: totalPayableCents,
      };
    });
  }
);

/**
 * 2. Enviar comprovante de pagamento bancário da fatura pelo lojista
 */
export const submitStoreInvoicePaymentProof = createServerFn({ method: "POST" })
  .validator(
    z.object({
      invoiceId: z.string().uuid(),
      receiptUrl: z.string().url("URL de comprovante inválida"),
      notes: z.string().max(500).optional(),
    })
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"]);
    const storeId = identity.store_id;

    const db = getServerClient();

    // Validação de autoridade: A fatura pertence de fato a esta loja?
    const { data: invoice, error: fetchErr } = await db
      .from("platform_invoices")
      .select("id, status, store_id, notes")
      .eq("id", data.invoiceId)
      .eq("store_id", storeId)
      .single();

    if (fetchErr || !invoice) {
      throw new Error("Fatura não encontrada ou não pertence à sua loja.");
    }

    if (invoice.status === "paid") {
      throw new Error("Esta fatura já foi confirmada como paga pela administração.");
    }

    const now = new Date().toISOString();
    const proofNote = data.notes
      ? `[${now.slice(0, 10)}] ${data.notes}`
      : `Comprovante bancário anexado em ${now.slice(0, 16)}`;
    const updatedNotes = [invoice.notes, proofNote].filter(Boolean).join(" | ");

    const { error: updateErr } = await db
      .from("platform_invoices")
      .update({
        receipt_url: data.receiptUrl,
        notes: updatedNotes,
      })
      .eq("id", data.invoiceId);

    if (updateErr) {
      console.error("[invoices.functions] Erro ao anexar comprovante:", updateErr);
      throw new Error("Falha ao salvar comprovante: " + updateErr.message);
    }

    // Registra evento para auditoria
    try {
      await db.from("forensic_audit_events").insert({
        actor_id: identity.id,
        actor_role: "merchant",
        target_entity_type: "platform_invoice",
        target_entity_id: data.invoiceId,
        action: "invoice_payment_proof_submitted",
        payload_snapshot: { receipt_url: data.receiptUrl, store_id: storeId },
      });
    } catch (auditError) {
      console.error("[invoices.functions] Falha ao registrar auditoria do comprovante:", auditError);
    }

    return {
      success: true,
      message: "Comprovante enviado com sucesso! A administração realizará a conferência e baixa.",
    };
  });

/**
 * 3. Detalhes de PIX da Plataforma para liquidação de fatura
 */
export const getStoreInvoicePixDetails = createServerFn({ method: "GET" })
  .validator(z.object({ invoiceId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"]);
    const storeId = identity.store_id;
    const db = getServerClient();

    const { data: inv } = await db
      .from("platform_invoices")
      .select("id, amount_cents, description, status, due_date")
      .eq("id", data.invoiceId)
      .eq("store_id", storeId)
      .single();

    if (!inv) throw new Error("Fatura não encontrada.");

    const pixKey = process.env.PLATFORM_PIX_KEY?.trim();
    const beneficiaryName = process.env.PLATFORM_PIX_BENEFICIARY_NAME?.trim();
    if (!pixKey || !beneficiaryName) {
      throw new Error("Pagamento Pix da plataforma ainda não está configurado; solicite os dados oficiais à administração.");
    }

    return {
      invoiceId: inv.id,
      amountCents: inv.amount_cents,
      pixKey,
      beneficiaryName,
      // O payload copia-e-cola só é exibido quando gerado por um provedor Pix real.
      pixCopyPaste: null,
    };
  });

/**
 * 4. Iniciar pagamento self-service de fatura da loja (Pix / Cartão / Boleto via Gateway com fallback Pix Plataforma)
 */
export const initiateStoreInvoicePayment = createServerFn({ method: "POST" })
  .validator(
    z.object({
      invoiceId: z.string().uuid(),
      method: z.enum(["pix", "credit_card", "boleto"]).default("pix"),
      cardToken: z.string().optional().nullable(),
      installments: z.number().int().min(1).max(12).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"]);
    const storeId = identity.store_id;
    const db = getServerClient();

    const [{ data: inv, error: invErr }, { data: store }] = await Promise.all([
      db
        .from("platform_invoices")
        .select("id, store_id, description, amount_cents, status, due_date, notes")
        .eq("id", data.invoiceId)
        .eq("store_id", storeId)
        .single(),
      db
        .from("stores")
        .select("id, name, email, cnpj")
        .eq("id", storeId)
        .single(),
    ]);

    if (invErr || !inv) {
      throw new Error("Fatura não encontrada para esta loja.");
    }
    if (inv.status === "paid") {
      return {
        invoiceId: inv.id,
        status: "paid" as const,
        amountCents: inv.amount_cents,
        pixQrCodeBase64: null,
        pixCopyPaste: null,
        pixKey: null,
        beneficiaryName: null,
        gatewayMessage: "Esta fatura já está quitada.",
      };
    }

    const payerEmail = (store?.email || identity.email || "").trim();
    const payerName = (store?.name || "Empresa Waesy").trim();

    if (payerEmail && inv.amount_cents > 0) {
      try {
        const { createGatewayPayment } = await import("./payment-gateway.server");
        const gw = await createGatewayPayment({
          orderId: inv.id,
          amountCents: inv.amount_cents,
          method: data.method,
          idempotencyKey: `store_invoice_${inv.id}_${data.method}_${new Date().toISOString().slice(0, 10)}`,
          payer: {
            name: payerName,
            email: payerEmail,
            cpf: store?.cnpj || undefined,
          },
          cardToken: data.cardToken || undefined,
          installments: data.installments,
          context: "invoice",
        });

        if (gw.status === "paid") {
          await db
            .from("platform_invoices")
            .update({
              status: "paid",
              paid_at: new Date().toISOString(),
              notes: inv.notes
                ? `${inv.notes} | Pago via ${gw.provider} (${gw.providerRef})`
                : `Pago via ${gw.provider} (${gw.providerRef})`,
            })
            .eq("id", inv.id);

          const { activateStorePlanFromInvoice } = await import("./plan-activation.server");
          await activateStorePlanFromInvoice(db, {
            invoiceId: inv.id,
            storeId,
            notes: inv.notes,
            actorId: identity.id,
            actorRole: "merchant",
          });
        }

        return {
          invoiceId: inv.id,
          status: gw.status,
          amountCents: inv.amount_cents,
          pixQrCodeBase64: gw.pix?.qrCodeBase64 || null,
          pixCopyPaste: gw.pix?.qrCode || null,
          pixKey: process.env.PLATFORM_PIX_KEY?.trim() || null,
          beneficiaryName: process.env.PLATFORM_PIX_BENEFICIARY_NAME?.trim() || null,
          gatewayMessage:
            gw.status === "paid"
              ? "Pagamento aprovado! Seu plano e módulos foram ativados."
              : "Cobrança gerada. Assim que o pagamento for confirmado, seu plano será ativado automaticamente.",
        };
      } catch (gwErr: any) {
        const pixKey = process.env.PLATFORM_PIX_KEY?.trim() || null;
        const beneficiaryName = process.env.PLATFORM_PIX_BENEFICIARY_NAME?.trim() || null;
        return {
          invoiceId: inv.id,
          status: "pending" as const,
          amountCents: inv.amount_cents,
          pixQrCodeBase64: null,
          pixCopyPaste: null,
          pixKey,
          beneficiaryName,
          gatewayMessage: pixKey
            ? "Use a chave Pix oficial da plataforma abaixo e anexe o comprovante na Central de Faturas."
            : gwErr?.message || "Anexe o comprovante de pagamento na Central de Faturas para liberação.",
        };
      }
    }

    const pixKey = process.env.PLATFORM_PIX_KEY?.trim() || null;
    const beneficiaryName = process.env.PLATFORM_PIX_BENEFICIARY_NAME?.trim() || null;
    return {
      invoiceId: inv.id,
      status: "pending" as const,
      amountCents: inv.amount_cents,
      pixQrCodeBase64: null,
      pixCopyPaste: null,
      pixKey,
      beneficiaryName,
      gatewayMessage: pixKey
        ? "Use a chave Pix oficial da plataforma abaixo e anexe o comprovante na Central de Faturas."
        : "Conclua o pagamento e anexe o comprovante na Central de Faturas.",
    };
  });
