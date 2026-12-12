import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const extractor = fs.readFileSync(path.join(root, "src/services/travel-ai-extractor.functions.ts"), "utf8");
const checkout = fs.readFileSync(path.join(root, "src/components/tourism/studio/travel-proposal-checkout-modal.tsx"), "utf8");
const pipeline = fs.readFileSync(path.join(root, "src/services/travel-canonical-pipeline.functions.ts"), "utf8");
const lifecycle = fs.readFileSync(path.join(root, "src/services/travel-lifecycle.functions.ts"), "utf8");
const voucherMigration = fs.readFileSync(path.join(root, "supabase/migrations/20270119000000_p0_atomic_voucher_apply.sql"), "utf8");

describe("Turismo — integridade de OCR, proposta e checkout W12", () => {
  it("mantém fallback de OCR sem preço, inclusões ou confiança inventados", () => {
    expect(extractor).toContain("O provedor de IA não conseguiu extrair dados estruturados");
    expect(extractor).not.toContain('destination_city: data.destinationHint || "Destino a Definir"');
    expect(extractor).toContain("price_cents: extracted.price_cents ?? null");
    expect(extractor).toContain("installment_cents: finalInstallmentCents ?? null");
    expect(extractor).toContain("inclusions: Array.isArray(extracted.inclusions) ? extracted.inclusions : []");
    expect(extractor).toContain("confidence_score: extracted.confidence_score ?? 0");
  });

  it("não cria cobrança ou Pix com defaults comerciais artificiais", () => {
    expect(checkout).toContain("A proposta ainda não possui preço confirmado pela agência.");
    expect(checkout).not.toContain("mockPixCode");
    expect(checkout).not.toContain("278760");
    expect(checkout).toContain("paymentPreference");
    expect(checkout).toContain("cartao_operadora");
  });

  it("mantém OCR revisável e aplicação protegida por RPC/conflitos", () => {
    expect(pipeline).toContain('extraction_status: "needs_review"');
    expect(pipeline).toContain("applyParsedVoucherToTrip");
    expect(pipeline).toContain("idempotencyKey: `ocr-trip:");
    expect(lifecycle).toContain('rpc("apply_operator_voucher_atomic"');
    expect(voucherMigration).toContain("travel_document_conflicts");
    expect(voucherMigration).toContain("Aplicação bloqueada");
  });
});
