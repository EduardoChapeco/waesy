import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  NICHE_DICTIONARY_REGISTRY,
  getNicheTranslation,
} from "@/lib/niches/niche-dictionary";
import { NICHE_SEMANTICS_REGISTRY } from "@/lib/niches/niche-semantics";
import { UNIFIED_NICHE_SPECS } from "@/lib/niches/niche-ssot";
import { formatNicheNotification } from "@/services/notifications.functions";
import {
  checkStoreVerticalAccess,
  resolveStorePlanScope,
  resolveTargetVerticalFromPath,
} from "@/lib/architecture/vertical-entitlement";
import { NicheSpecificationsDisplay } from "@/components/common/niche-specifications-display";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...rest }: any) => React.createElement("a", { href: to, ...rest }, children),
}));

describe("Onda 2 — Isolamento Multi-Nicho, Biblioteca Completa de Termos & Entitlement Estrito", () => {
  it("2.1a: NICHE_DICTIONARY_REGISTRY cobre todos os nichos canônicos de semantics + ssot sem fallback cego para varejo", () => {
    const requiredKeys = Array.from(
      new Set([...Object.keys(NICHE_SEMANTICS_REGISTRY), ...Object.keys(UNIFIED_NICHE_SPECS)]),
    );

    const missing = requiredKeys.filter((k) => !(k in NICHE_DICTIONARY_REGISTRY));
    expect(missing).toEqual([]);

    const retailTerms = NICHE_DICTIONARY_REGISTRY.retail;
    expect(getNicheTranslation("pharmacy").terms.item).not.toBe(retailTerms.item);
    expect(getNicheTranslation("education").terms.client).not.toBe(retailTerms.client);
    expect(getNicheTranslation("organizations").terms.client).not.toBe(retailTerms.client);
    expect(getNicheTranslation("news").terms.item).not.toBe(retailTerms.item);
    expect(getNicheTranslation("rental").terms.order).not.toBe(retailTerms.order);
    expect(getNicheTranslation("healthcare").terms.client).toBe("Paciente");
    expect(getNicheTranslation("creator").terms.client).toBe("Aluno / Seguidor");
    expect(getNicheTranslation("wholesale").terms.catalog).not.toBe(retailTerms.catalog);
  });

  it("2.1b: formatNicheNotification usa terminologia do nicho e não vaza 'fase de separação' para Turismo, Farmácia ou Educação", () => {
    for (const nicheId of ["tourism", "pharmacy", "education", "legal", "organizations", "rental", "news"]) {
      const notif = formatNicheNotification(nicheId, "order_confirmed", {
        customerName: "Carlos",
        itemName: "Plano X",
      });
      expect(notif.message.toLowerCase(), `Vazamento de varejo em ${nicheId}`).not.toContain("fase de separação");
    }
  });

  it("2.2: NicheSpecificationsDisplay bloqueia atributos de Veículos/Imóveis quando nicheId é Turismo ou Vagas", () => {
    const pollutedAttrs = {
      brand: "Operadora Sul",
      bedrooms: 3,
      suites: 1,
      mileage: 42000,
      year: 2023,
      fipe_price_cents: 8900000,
      plate_end: "7",
      battery_health: 91,
      destination: "Bariloche",
    };

    const tourismHtml = renderToStaticMarkup(
      React.createElement(NicheSpecificationsDisplay, {
        nicheId: "tourism",
        attributes: pollutedAttrs,
      }),
    );

    expect(tourismHtml).not.toContain("Quilometragem");
    expect(tourismHtml).not.toContain("Final da Placa");
    expect(tourismHtml).not.toContain("Tabela FIPE");
    expect(tourismHtml).not.toContain("Quartos");
    expect(tourismHtml).not.toContain("Suítes");
    expect(tourismHtml).not.toContain("Saúde da Bateria");

    // Em veículos deve exibir campos veiculares normalmente
    const vehicleHtml = renderToStaticMarkup(
      React.createElement(NicheSpecificationsDisplay, {
        nicheId: "vehicles",
        attributes: pollutedAttrs,
      }),
    );
    expect(vehicleHtml).toContain("Quilometragem");
    expect(vehicleHtml).toContain("Tabela FIPE");
    expect(vehicleHtml).not.toContain("Quartos");
  });

  it("2.3a: Loja 'pro' com primary_niche_id dedicado (ex: gastronomy ou legal) NÃO recebe hasAllAccess irrestrito sem waesy_bundle_pro", () => {
    const gastroPro = {
      subscription_tier: "pro",
      primary_niche_id: "gastronomy",
    };

    expect(resolveStorePlanScope(gastroPro).hasAllAccess).toBe(false);
    expect(checkStoreVerticalAccess(gastroPro, { pathname: "/workspace/turismo/grupos" }).allowed).toBe(false);
    expect(checkStoreVerticalAccess(gastroPro, { pathname: "/workspace/advocacia" }).allowed).toBe(false);
    expect(checkStoreVerticalAccess(gastroPro, { pathname: "/workspace/gastronomia" }).allowed).toBe(true);
    expect(checkStoreVerticalAccess(gastroPro, { pathname: "/workspace/copilot" }).allowed).toBe(true);

    expect(resolveTargetVerticalFromPath("/workspace/pacotes")).toBe("services");
    expect(resolveTargetVerticalFromPath("/workspace/noticias")).toBe("news");
    expect(resolveTargetVerticalFromPath("/workspace/conteudo/receitas")).toBe("gastronomy");
    expect(resolveTargetVerticalFromPath("/workspace/relatorios/gastronomia")).toBe("gastronomy");
  });

  it("2.3b: NicheOperationalGuard não exibe botão de bypass ('Acessar esta ferramenta mesmo assim') por padrão", () => {
    const guardHtml = renderToStaticMarkup(
      React.createElement(
        NicheOperationalGuard,
        {
          targetNiche: "gastronomy",
          toolTitle: "KDS Cozinha",
          store: { primary_niche_id: "tourism", name: "Agência Horizonte" },
        },
        React.createElement("div", null, "CONTEUDO_SECRETO_COZINHA"),
      ),
    );

    expect(guardHtml).not.toContain("CONTEUDO_SECRETO_COZINHA");
    expect(guardHtml).not.toContain("Acessar esta ferramenta mesmo assim");
  });
});
