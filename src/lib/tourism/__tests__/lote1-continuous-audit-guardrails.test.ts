import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { proposalToEditorialClassified } from "@/lib/tourism/proposal-editorial-mapper";
import { buildWordCompatibleDocHtml } from "@/lib/documents/document-export";
import { resolveSafeContractPdfUrl } from "@/components/commerce/dynamic-sections/portal-contracts-widget";
import { calcCommercialConditions } from "@/lib/pricing/price-calculator";

describe("Lote 1 — Continuous Audit Regressions & Guardrails", () => {
  it("proposalToEditorialClassified emite pix_discount_percent com teto de 50% e preserva room_rates como objeto", () => {
    const mapped = proposalToEditorialClassified({
      id: "prop-1",
      public_token: "tok-1",
      store_id: "store-1",
      title: "Maceió All Inclusive",
      destination_city: "Maceió",
      status: "sent",
      adults_count: 2,
      children_count: 0,
      pricing: {
        currency: "BRL",
        base_price_cents: 518236,
        boarding_tax_cents: 35216,
        other_taxes_cents: 0,
        discount_cents: 0,
        total_price_cents: 553452,
        total_cents: 553452,
        pix_discount_percent: 7,
        installments_options: [{ installments_count: 10, installment_amount_cents: 55345 }],
      },
      custom_fields: {
        room_rates: {
          single_cents: 390000,
          double_cents: 553452,
        },
      },
      flights: [],
      hotels: [],
      transfers: [],
      tours: [],
      itinerary: [],
      includes: ["Hospedagem"],
      excludes: [],
    } as any);

    expect(mapped.attributes.pix_discount_percent).toBe(7);
    expect(Array.isArray(mapped.attributes.room_rates)).toBe(false);
    expect((mapped.attributes.room_rates as any)?.double_cents).toBe(553452);

    const zeroPix = proposalToEditorialClassified({
      id: "prop-2",
      public_token: "tok-2",
      store_id: "store-1",
      title: "Gramado",
      destination_city: "Gramado",
      status: "sent",
      adults_count: 2,
      children_count: 0,
      pricing: {
        currency: "BRL",
        total_price_cents: 200000,
        total_cents: 200000,
        installments_options: [],
      },
      flights: [],
      hotels: [],
      transfers: [],
      tours: [],
      itinerary: [],
      includes: [],
      excludes: [],
    } as any);

    expect(zeroPix.attributes.pix_discount_percent).toBe(0);
    expect(zeroPix.attributes.room_rates).toBeUndefined();
  });

  it("buildWordCompatibleDocHtml prioriza bodyHtml do Studio sobre markdownContent e mantém fallback Markdown", () => {
    const withDom = buildWordCompatibleDocHtml({
      title: "Proposta Maceió",
      agencyName: "Excelência Tour",
      bodyHtml: '<div data-studio-canvas="true"><h1>Lâmina Completa</h1></div>',
      markdownContent: "# Resumo Curto",
      pageFormat: "letter-portrait",
    });

    expect(withDom).toContain('data-studio-canvas="true"');
    expect(withDom).not.toContain("Resumo Curto");
    expect(withDom).not.toContain('<table class="header-table">');
    expect(withDom).toContain("size: 8.5in 11in;");

    const markdownOnly = buildWordCompatibleDocHtml({
      title: "Minuta",
      agencyName: "Excelência Tour",
      markdownContent: "# Cláusula 1\n\nTexto contratual.",
      pageFormat: "a4-landscape",
    });

    expect(markdownOnly).toContain('<table class="header-table">');
    expect(markdownOnly).toContain("Cláusula 1");
    expect(markdownOnly).toContain("size: 29.7cm 21.0cm;");
  });

  it("resolveSafeContractPdfUrl bloqueia esquemas perigosos e aceita apenas http(s) ou relativo", () => {
    expect(resolveSafeContractPdfUrl("https://cdn.waesy.com.br/contratos/1.pdf")).toBe(
      "https://cdn.waesy.com.br/contratos/1.pdf",
    );
    expect(resolveSafeContractPdfUrl("/contrato/abc-123")).toBe("/contrato/abc-123");
    expect(resolveSafeContractPdfUrl("javascript:alert(1)")).toBeNull();
    expect(resolveSafeContractPdfUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(resolveSafeContractPdfUrl("//evil.example/file.pdf")).toBeNull();
    expect(resolveSafeContractPdfUrl("#")).toBeNull();
  });

  it("calcCommercialConditions não aplica desconto PIX sintético de 5% quando omitido (B.33)", () => {
    const calc = calcCommercialConditions({
      basePriceCents: 100000,
    });
    expect(calc.pixDiscountPercent).toBe(0);
    expect(calc.pixPriceCents).toBe(100000);
  });

  it("guardrail estático: zero imports de @/lib/adapters em código de produção src/", () => {
    const srcRoot = path.resolve(process.cwd(), "src");
    const offenders: string[] = [];

    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === "__tests__") continue;
          walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.ts") && !entry.name.endsWith(".test.tsx")) {
          const content = fs.readFileSync(full, "utf8");
          if (/from\s+["']@\/lib\/adapters["']/.test(content)) {
            offenders.push(path.relative(process.cwd(), full));
          }
        }
      }
    };

    walk(srcRoot);
    expect(offenders).toEqual([]);
  });

  it("guardrail estático: office-contract-viewer libera altura no print", () => {
    const viewerPath = path.resolve(
      process.cwd(),
      "src/components/commerce/dynamic-sections/office-contract-viewer.tsx",
    );
    const content = fs.readFileSync(viewerPath, "utf8");
    expect(content).toContain("print:max-h-none");
    expect(content).toContain("print:overflow-visible");
  });

  it("guardrail estático: server-client-noop-shim exporta StudioFrame e CanvasArtboard para SSR", () => {
    const shimPath = path.resolve(process.cwd(), "src/lib/server-client-noop-shim.ts");
    const content = fs.readFileSync(shimPath, "utf8");
    expect(content).toContain("export const StudioFrame");
    expect(content).toContain("export const CanvasArtboard");
  });
});
