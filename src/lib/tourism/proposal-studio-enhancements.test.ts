import { describe, expect, it } from "vitest";
import {
  buildDefaultWebPageConfig,
  buildWebPageUpsertPayload,
} from "./proposal-normalization";
import { TEMPLATE_DEFAULT_PALETTES } from "./proposal-theme-palettes";
import { PROPOSAL_TEMPLATES, getProposalTemplate } from "@/components/tourism/proposals/templates";

describe("Proposal Studio Enhancements (Timer/Popup, Políticas, PDFs e Templates)", () => {
  it("preserva countdown_config expandido, policies_config e advisor_knowledge_docs no payload", () => {
    const base = buildDefaultWebPageConfig({ id: "prop-1", title: "Cancún 2026" });
    const payload = buildWebPageUpsertPayload("prop-1", {
      ...base,
      countdown_config: {
        enabled: true,
        mode: "custom",
        custom_ends_at: "2026-12-31T23:59:00.000Z",
        label: "Oferta Relâmpago",
        subtitle: "Últimas vagas com tarifa promocional",
        placement: "modal_popup",
        corner_position: "bottom_right",
        bg_color: "#111827",
        text_color: "#FFFFFF",
        image_url: "https://example.com/banner.jpg",
        cta_label: "Garantir Agora",
        auto_open_modal: true,
      },
      policies_config: {
        agency_policies: "Atendimento 24h via plantão.",
        general_policies: "Check-in às 15h e check-out às 12h.",
        cancellation_rules: "Reembolso conforme regra da operadora.",
        baggage_rules: "1 mala de mão 10kg inclusa.",
      },
      advisor_knowledge_docs: [
        {
          id: "doc-1",
          name: "Tarifario_Cancun.pdf",
          category: "tarifas",
          extracted_text: "Tarifa net adulto R$ 4.900, criança até 11 anos R$ 2.900.",
        },
      ],
    });

    expect(payload.countdown_config?.placement).toBe("modal_popup");
    expect(payload.countdown_config?.bg_color).toBe("#111827");
    expect(payload.countdown_config?.auto_open_modal).toBe(true);
    expect(payload.policies_config?.agency_policies).toContain("Atendimento 24h");
    expect(payload.advisor_knowledge_docs).toHaveLength(1);
    expect(payload.advisor_knowledge_docs?.[0].name).toBe("Tarifario_Cancun.pdf");
  });

  it("registra e resolve os novos templates magazine-split, resort-luxury e minimal-invoice", () => {
    const ids = PROPOSAL_TEMPLATES.map((t) => t.id);
    expect(ids).toContain("magazine-split");
    expect(ids).toContain("resort-luxury");
    expect(ids).toContain("minimal-invoice");

    expect(TEMPLATE_DEFAULT_PALETTES["magazine-split"]).toBeDefined();
    expect(TEMPLATE_DEFAULT_PALETTES["resort-luxury"]).toBeDefined();
    expect(TEMPLATE_DEFAULT_PALETTES["minimal-invoice"]).toBeDefined();

    expect(getProposalTemplate("magazine-split")).toBeTypeOf("function");
    expect(getProposalTemplate("resort-luxury")).toBeTypeOf("function");
    expect(getProposalTemplate("minimal-invoice")).toBeTypeOf("function");
  });
});
