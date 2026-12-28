import { describe, it, expect } from "vitest";
import { resolveUnifiedNicheId, tryResolveUnifiedNicheId } from "@/lib/niches/niche-ssot";
import { getNicheSemantics, isPartnerLawEligibleStore, isServicesLikeNiche } from "@/lib/niches/niche-semantics";
import { getNicheTranslation } from "@/lib/niches/niche-dictionary";
import { resolveStorePlanScope } from "@/lib/architecture/vertical-entitlement";
import { getNicheStages } from "@/lib/niches/niche-manifest";

describe("Resolução Canônica de Nicho — Salão de Beleza", () => {
  it("reconhece nome fantasia com Beauty/Beleza/Cabelo/Esmalteria mesmo sem 'salão' nem segmento salvo", () => {
    expect(tryResolveUnifiedNicheId({ name: "Rafaella Beauty Studio" })).toBe("beauty_salon");
    expect(resolveUnifiedNicheId({ name: "Studio Beleza Pura" })).toBe("beauty_salon");
    expect(resolveUnifiedNicheId({ name: "Espaço Cabelos & Unhas" })).toBe("beauty_salon");
    expect(resolveUnifiedNicheId({ name: "Esmalteria Bella" })).toBe("beauty_salon");
  });

  it("refina guarda-chuva amplo 'services' para 'beauty_salon' quando enabled_niches ou nome indicam salão", () => {
    expect(
      resolveUnifiedNicheId({ name: "Rafaella Beauty Studio", segment: "services" }),
    ).toBe("beauty_salon");
    expect(
      resolveUnifiedNicheId({ name: "Espaço R", segment: "services", enabled_niches: ["beauty_salon"] }),
    ).toBe("beauty_salon");
  });

  it("reconhece aliases explícitos em primary_niche_id, niche_id, settings e enabled_niches", () => {
    expect(resolveUnifiedNicheId({ primary_niche_id: "salao_de_beleza" })).toBe("beauty_salon");
    expect(resolveUnifiedNicheId({ niche_id: "beleza" })).toBe("beauty_salon");
    expect(resolveUnifiedNicheId({ settings: { niche_id: "beauty_studio" } })).toBe("beauty_salon");
    expect(resolveUnifiedNicheId({ enabled_niches: ["hair_salon"] })).toBe("beauty_salon");
  });

  it("propaga semântica, dicionário, elegibilidade Salão-Parceiro e escopo vertical para 'services'", () => {
    const store = { name: "Rafaella Beauty Studio", segment: "beleza", subscription_tier: "vertical_starter" };
    const semantics = getNicheSemantics(store);
    expect(semantics.unifiedNicheId).toBe("beauty_salon");
    expect(isServicesLikeNiche(semantics)).toBe(true);
    expect(isPartnerLawEligibleStore(store)).toBe(true);
    expect(getNicheTranslation("salao_de_beleza").nicheId).toBe("beauty_salon");
    expect(resolveStorePlanScope(store).scope).toBe("services");
    expect(resolveStorePlanScope({ name: "Rafaella Beauty Studio", subscription_tier: "vertical_starter" }).scope).toBe("services");
    const crmStages = getNicheStages("crm", "beauty_salon").map((s) => s.label);
    expect(crmStages).toContain("Avaliação Capilar");
    expect(crmStages).not.toContain("Novo Contato");
  });

  it("não sequestra barbearia nem clínica de estética nem restaurante para beauty_salon", () => {
    expect(resolveUnifiedNicheId({ name: "Barbearia Imperial" })).toBe("barbershop");
    expect(resolveUnifiedNicheId({ name: "Clínica Estética Avançada" })).toBe("aesthetics_clinic");
    expect(resolveUnifiedNicheId({ name: "Restaurante Sabor da Serra" })).toBe("gastronomy");
  });
});
