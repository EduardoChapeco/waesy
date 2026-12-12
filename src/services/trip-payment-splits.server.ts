import { getServerClient } from "@/lib/supabase";
import {
  computeOperatorSettlement,
  type OperatorSettlementSummary,
  type TripPaymentSplitInput,
} from "@/lib/travel/operator-settlement-engine";
import {
  assertActiveStoreFinancialAccount,
  ensureStoreFinancialAccountsSeeded,
  type StoreFinancialAccountDTO,
} from "./financial-accounts.functions";

export interface SyncTripPaymentSplitsParams {
  supabase: ReturnType<typeof getServerClient>;
  storeId: string;
  tripId: string;
  tripNumber?: string | null;
  operatorName?: string | null;
  destination?: string | null;
  actorProfileId: string;
  grossSaleCents: number;
  agencyRevenueCents: number;
  dueDateFallback?: string | null;
  splits: TripPaymentSplitInput[];
}

export async function syncTripPaymentSplitsAndAccounting(
  params: SyncTripPaymentSplitsParams,
): Promise<{
  savedSplits: any[];
  settlement: OperatorSettlementSummary;
}> {
  const {
    supabase,
    storeId,
    tripId,
    tripNumber,
    operatorName,
    destination,
    actorProfileId,
    grossSaleCents,
    agencyRevenueCents,
    dueDateFallback,
    splits,
  } = params;

  const storeAccounts = await ensureStoreFinancialAccountsSeeded(supabase, storeId, actorProfileId);
  const accountById = new Map<string, StoreFinancialAccountDTO>();
  for (const acc of storeAccounts) {
    accountById.set(acc.id, acc);
  }

  // Validar estritamente contas vinculadas e derivar custódia da conta configurada
  const normalizedSplits: TripPaymentSplitInput[] = [];
  for (const rawSplit of splits) {
    const payerName = String(rawSplit.payer_name || "").trim();
    const amountCents = Math.max(0, Math.round(Number(rawSplit.amount_cents || 0)));
    if (!payerName && amountCents <= 0) continue;

    let resolvedAccount: StoreFinancialAccountDTO | null = null;
    if (rawSplit.financial_account_id) {
      resolvedAccount =
        accountById.get(rawSplit.financial_account_id) ||
        (await assertActiveStoreFinancialAccount(supabase, storeId, rawSplit.financial_account_id));
    }

    const custodyHolder: "agency" | "operator" = resolvedAccount
      ? resolvedAccount.custody_holder
      : rawSplit.custody_holder === "operator"
        ? "operator"
        : "agency";

    const paymentMethod = rawSplit.payment_method || resolvedAccount?.settlement_channel || "pix";
    const status =
      paymentMethod === "faturado" && rawSplit.status === "pending"
        ? "billed"
        : rawSplit.status || "pending";

    normalizedSplits.push({
      ...rawSplit,
      payer_name: payerName || "Pagador",
      amount_cents: amountCents,
      financial_account_id: resolvedAccount?.id || null,
      custody_holder: custodyHolder,
      payment_method: paymentMethod,
      status,
      installments_count: Math.max(1, Math.min(48, Math.round(Number(rawSplit.installments_count || 1)))),
    });
  }

  // Preservar vínculos já existentes de caixa para evitar duplicidade
  const { data: existingRows } = await supabase
    .from("travel_trip_payment_splits")
    .select("id, cash_register_id, cash_register_entry_id, financial_transaction_id")
    .eq("store_id", storeId)
    .eq("trip_id", tripId);

  const existingById = new Map<string, any>();
  for (const r of existingRows || []) {
    existingById.set(r.id, r);
  }

  // Substituir splits da viagem mantendo IDs quando fornecidos
  await supabase
    .from("travel_trip_payment_splits")
    .delete()
    .eq("store_id", storeId)
    .eq("trip_id", tripId);

  let savedSplits: any[] = [];
  if (normalizedSplits.length > 0) {
    const nowIso = new Date().toISOString();
    const rowsToInsert = normalizedSplits.map((s) => {
      const prev = s.id ? existingById.get(s.id) : null;
      return {
        ...(s.id ? { id: s.id } : {}),
        store_id: storeId,
        trip_id: tripId,
        financial_account_id: s.financial_account_id || null,
        payer_name: s.payer_name,
        payer_document: s.payer_document || null,
        pax_group_label: s.pax_group_label || null,
        passenger_names: Array.isArray(s.passenger_names) ? s.passenger_names : [],
        payment_method: s.payment_method,
        custody_holder: s.custody_holder,
        amount_cents: s.amount_cents,
        installments_count: s.installments_count || 1,
        due_date: s.due_date || null,
        paid_at: s.status === "paid" ? nowIso : null,
        status: s.status,
        boleto_barcode: s.boleto_barcode || null,
        receipt_reference: s.receipt_reference || null,
        cash_register_id: prev?.cash_register_id || null,
        cash_register_entry_id: prev?.cash_register_entry_id || null,
        financial_transaction_id: prev?.financial_transaction_id || null,
        notes: s.notes || null,
        created_by: actorProfileId,
        updated_at: nowIso,
      };
    });

    const { data: inserted, error: insErr } = await supabase
      .from("travel_trip_payment_splits")
      .insert(rowsToInsert)
      .select("*");

    if (insErr) {
      throw new Error(`Erro ao persistir rateio de pagamentos: ${insErr.message}`);
    }
    savedSplits = inserted || [];
  }

  // Sincronizar entradas no Caixa Aberto quando o split entrou em conta do tipo cash_drawer e status === 'paid'
  const { data: openRegister } = await supabase
    .from("cash_registers")
    .select("id")
    .eq("store_id", storeId)
    .eq("status", "open")
    .order("opened_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (openRegister?.id && savedSplits.length > 0) {
    for (const split of savedSplits) {
      if (split.status !== "paid" || split.custody_holder !== "agency" || split.amount_cents <= 0) {
        continue;
      }
      if (split.cash_register_entry_id) continue;

      const acc = split.financial_account_id ? accountById.get(split.financial_account_id) : null;
      const shouldHitCashDrawer = Boolean(acc?.linked_cash_register_required || acc?.account_type === "cash_drawer");
      if (!shouldHitCashDrawer) continue;

      const extRef = `trip_split:${split.id}`;
      const { data: existingEntry } = await supabase
        .from("cash_register_entries")
        .select("id")
        .eq("external_reference_id", extRef)
        .maybeSingle();

      if (!existingEntry) {
        const entryMethod =
          split.payment_method === "dinheiro"
            ? "cash"
            : split.payment_method === "pix"
              ? "pix"
              : split.payment_method === "cartao_credito"
                ? "credit"
                : split.payment_method === "cartao_debito"
                  ? "debit"
                  : "other";

        const { data: newEntry } = await supabase
          .from("cash_register_entries")
          .insert({
            cash_register_id: openRegister.id,
            amount_cents: split.amount_cents,
            entry_type: entryMethod,
            financial_account_id: split.financial_account_id,
            notes: `Viagem ${tripNumber || tripId.slice(0, 8)} — ${split.payer_name}${split.pax_group_label ? ` (${split.pax_group_label})` : ""}`,
            created_by: actorProfileId,
            channel_source: "tourism_voucher",
            marketplace_fee_cents: 0,
            net_payout_cents: split.amount_cents,
            external_reference_id: extRef,
          })
          .select("id")
          .maybeSingle();

        if (newEntry?.id) {
          await supabase
            .from("travel_trip_payment_splits")
            .update({
              cash_register_id: openRegister.id,
              cash_register_entry_id: newEntry.id,
            })
            .eq("id", split.id);
        }
      }
    }
  }

  // Apuração contábil universal Agência × Operadora
  const settlement = computeOperatorSettlement({
    grossSaleCents,
    agencyRevenueCents,
    splits: normalizedSplits,
  });

  // Atualizar Ficha Financeira Soberana (travel_sale_financial_sheets)
  const { data: sheet } = await supabase
    .from("travel_sale_financial_sheets")
    .select("id, received_cents, receivable_status")
    .eq("store_id", storeId)
    .eq("trip_id", tripId)
    .maybeSingle();

  if (sheet?.id) {
    const isAgencySettled = settlement.settlementDirection === "payable_to_operator";
    await supabase
      .from("travel_sale_financial_sheets")
      .update({
        collected_by_agency_cents: settlement.collectedByAgencyTotalCents,
        collected_by_operator_cents: settlement.collectedByOperatorCents,
        billed_to_agency_cents: settlement.billedToAgencyCents,
        operator_payable_cents: settlement.operatorPayableCents,
        retained_cash_amount_cents: settlement.collectedByAgencyTotalCents,
        operator_balance_cents: settlement.operatorReceivableCents,
        expected_receipt_cents: settlement.operatorReceivableCents,
        is_cash_settled: isAgencySettled,
        receivable_status:
          settlement.operatorReceivableCents === 0
            ? "recebido"
            : Number(sheet.received_cents || 0) >= settlement.operatorReceivableCents
              ? "recebido"
              : Number(sheet.received_cents || 0) > 0
                ? "parcialmente_recebido"
                : "a_receber",
        requires_operator_invoice: settlement.operatorReceivableCents > 0,
        updated_by: actorProfileId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sheet.id);
  }

  // Sincronizar Passivo / Contas a Pagar à Operadora (financial_obligations)
  const opLabel = String(operatorName || "Operadora").trim() || "Operadora";
  const { data: existingObligation } = await supabase
    .from("financial_obligations")
    .select("id, status")
    .eq("store_id", storeId)
    .eq("source_type", "trip_operator_payable")
    .eq("source_id", tripId)
    .maybeSingle();

  if (settlement.operatorPayableCents > 0) {
    const obTitle = `Repasse Operadora ${opLabel} — ${tripNumber || destination || tripId.slice(0, 8)}`;
    const obNotes = `Recebido na agência: R$ ${(settlement.collectedByAgencyTotalCents / 100).toFixed(2)} | Faturado: R$ ${(settlement.billedToAgencyCents / 100).toFixed(2)} | Comissão/Over retida: R$ ${(settlement.agencyRevenueCents / 100).toFixed(2)}`;
    const dueDate =
      dueDateFallback && /^\d{4}-\d{2}-\d{2}/.test(dueDateFallback)
        ? dueDateFallback.slice(0, 10)
        : new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);

    if (existingObligation?.id) {
      if (existingObligation.status !== "paid") {
        await supabase
          .from("financial_obligations")
          .update({
            title: obTitle,
            supplier_name: opLabel,
            amount_cents: settlement.operatorPayableCents,
            notes: obNotes,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existingObligation.id);
      }
    } else {
      await supabase.from("financial_obligations").insert({
        store_id: storeId,
        title: obTitle,
        category: "operator_net_payable",
        supplier_name: opLabel,
        amount_cents: settlement.operatorPayableCents,
        due_date: dueDate,
        status: "pending",
        notes: obNotes,
        source_type: "trip_operator_payable",
        source_id: tripId,
        off_payroll: false,
        created_by: actorProfileId,
      });
    }
  } else if (existingObligation?.id && existingObligation.status !== "paid") {
    await supabase
      .from("financial_obligations")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", existingObligation.id);
  }

  return { savedSplits, settlement };
}
