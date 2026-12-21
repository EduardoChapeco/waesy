import { describe, expect, it } from "vitest";
import {
  buildCampaignDedupeKey,
  formatCampaignsToCsv,
  formatUtmLinksToCsv,
  parseCampaignsCsvPreview,
  sanitizeCsvCell,
} from "./ads-csv";

describe("ads-csv", () => {
  it("neutralizes spreadsheet formula injection characters", () => {
    expect(sanitizeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(sanitizeCsvCell("+1+1")).toBe("'+1+1");
    expect(sanitizeCsvCell("-100")).toBe("'-100");
    expect(sanitizeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(sanitizeCsvCell("Campanha Normal")).toBe("Campanha Normal");
  });

  it("parses valid CSV rows, detects in-file duplicates and flags invalid rows", () => {
    const csv = [
      "external_campaign_id,title,format,status,total_budget_reais,daily_budget_reais,target_location,target_radius_km",
      "meta_1,Promoção Verao,post_patrocinado,ativo,500.00,50.00,Sao Miguel do Oeste,15",
      "meta_1,Promoção Verao Duplicada,post_patrocinado,pausado,500.00,50.00,Sao Miguel do Oeste,15",
      ",A,post_patrocinado,pausado,10.00,5.00,Centro,5",
    ].join("\n");

    const preview = parseCampaignsCsvPreview(csv);
    expect(preview.valid).toHaveLength(1);
    expect(preview.valid[0].data.external_campaign_id).toBe("meta_1");
    expect(preview.valid[0].data.status).toBe("active");
    expect(preview.valid[0].data.total_budget_cents).toBe(50000);
    expect(preview.duplicateInFileCount).toBe(1);
    expect(preview.errors).toHaveLength(1);
    expect(preview.errors[0].rowNumber).toBe(4);
  });

  it("supports semicolon-delimited CSV with Portuguese headers", () => {
    const csv = [
      "id_externo;titulo;formato;orcamento_total;orcamento_diario;localidade;raio_km",
      "gads_99;Campanha Busca;busca_topo;350,50;50,00;Chapeco;20",
    ].join("\n");

    const preview = parseCampaignsCsvPreview(csv);
    expect(preview.valid).toHaveLength(1);
    expect(preview.valid[0].data.total_budget_cents).toBe(35050);
    expect(preview.valid[0].data.format).toBe("busca_topo");
  });

  it("generates deterministic dedupe keys prioritizing external_campaign_id", () => {
    expect(
      buildCampaignDedupeKey({ external_campaign_id: "ACT_123", title: "Qualquer", format: "post_patrocinado" }),
    ).toBe("ext:act_123");
    expect(
      buildCampaignDedupeKey({ external_campaign_id: null, title: "Oferta Café!", format: "story_patrocinado" }),
    ).toBe("local:oferta_cafe:story_patrocinado");
  });

  it("exports campaigns and UTM links to safe CSV documents", () => {
    const campCsv = formatCampaignsToCsv([
      {
        id: "c1",
        external_campaign_id: "ext_1",
        platform: "meta_ads",
        title: "=Campanha Teste",
        format: "post_patrocinado",
        status: "paused",
        target_location: "SMO",
        target_radius_km: 10,
        daily_budget_cents: 5000,
        total_budget_cents: 35000,
        spent_cents: 12000,
        impressions_count: 1000,
        clicks_count: 50,
        leads_count: 4,
        revenue_cents: 80000,
        created_at: "2026-12-21T00:00:00.000Z",
      },
    ]);
    expect(campCsv).toContain("'=Campanha Teste");
    expect(campCsv).toContain("meta_ads");

    const utmCsv = formatUtmLinksToCsv([
      {
        id: "u1",
        label: "Stories",
        targetPath: "/",
        source: "meta_ads",
        medium: "stories",
        campaign: "verao_2026",
        trackingUrl: "https://waesy.com.br/?utm_source=meta_ads&utm_medium=stories&utm_campaign=verao_2026",
        createdAt: "2026-12-21T00:00:00.000Z",
      },
    ]);
    expect(utmCsv).toContain("utm_campaign");
    expect(utmCsv).toContain("verao_2026");
  });
});
