import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  NICHE_DICTIONARY_REGISTRY,
  getNicheTranslation,
  type NicheTermKey,
} from "@/lib/niches/niche-dictionary";
import { NICHE_SEMANTICS_REGISTRY, getNicheSemantics } from "@/lib/niches/niche-semantics";
import { UNIFIED_NICHE_SPECS } from "@/lib/niches/niche-ssot";
import { getNicheManifest } from "@/lib/niches/niche-manifest";
import { KANBAN_NICHE_TAXONOMIES } from "@/lib/niches/kanban-niche-taxonomy";
import { getSidebarConfig } from "@/lib/workspace-navigation";
import { getNicheLabel } from "@/lib/ad-engine/niche-semantic-library";
import { formatNicheNotification } from "@/services/notifications.functions";
import {
  checkStoreVerticalAccess,
  resolveStorePlanScope,
  resolveTargetVerticalFromPath,
} from "@/lib/architecture/vertical-entitlement";
import { NicheSpecificationsDisplay } from "@/components/common/niche-specifications-display";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";
import { WorkspaceStoreProvider } from "@/components/workspace/workspace-store-context";

let mockLoaderData: any = undefined;

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...rest }: any) => React.createElement("a", { href: to, ...rest }, children),
  useLoaderData: () => mockLoaderData,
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
    mockLoaderData = undefined;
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
    expect(guardHtml).toContain("Agência Horizonte");
  });

  it("2.3c: NicheOperationalGuard resolve store de loaderData.store e WorkspaceStoreProvider quando prop store é omitida", () => {
    mockLoaderData = { store: { primary_niche_id: "tourism", name: "EXCELENCIA TOUR" } };
    const loaderResolvedHtml = renderToStaticMarkup(
      React.createElement(
        NicheOperationalGuard,
        {
          targetNiche: "tourism",
          toolTitle: "Cockpit de Turismo",
        },
        React.createElement("div", null, "COCKPIT_TURISMO_LIBERADO"),
      ),
    );
    expect(loaderResolvedHtml).toContain("COCKPIT_TURISMO_LIBERADO");

    mockLoaderData = undefined;
    const contextResolvedHtml = renderToStaticMarkup(
      React.createElement(
        WorkspaceStoreProvider,
        { store: { primary_niche_id: "tourism", name: "EXCELENCIA TOUR" } },
        React.createElement(
          NicheOperationalGuard,
          {
            targetNiche: "tourism",
            toolTitle: "Cockpit de Turismo",
          },
          React.createElement("div", null, "COCKPIT_CONTEXTO_LIBERADO"),
        ),
      ),
    );
    expect(contextResolvedHtml).toContain("COCKPIT_CONTEXTO_LIBERADO");

    const blockedWithRealNameHtml = renderToStaticMarkup(
      React.createElement(
        WorkspaceStoreProvider,
        { store: { primary_niche_id: "gastronomy", name: "Bistrô Central" } },
        React.createElement(
          NicheOperationalGuard,
          {
            targetNiche: "tourism",
            toolTitle: "Cockpit de Turismo",
          },
          React.createElement("div", null, "COCKPIT_TURISMO_BLOQUEADO"),
        ),
      ),
    );
    expect(blockedWithRealNameHtml).not.toContain("COCKPIT_TURISMO_BLOQUEADO");
    expect(blockedWithRealNameHtml).toContain("Bistrô Central");
    expect(blockedWithRealNameHtml).not.toContain("sua conta");
  });

  it("2.4a: Matriz completa 33x31 de termos: nenhum nicho em NICHE_DICTIONARY_REGISTRY possui chave vazia ou ausente", () => {
    const ALL_KEYS: NicheTermKey[] = [
      "client",
      "clients",
      "item",
      "items",
      "catalog",
      "newItem",
      "editItem",
      "order",
      "orders",
      "stock",
      "kds",
      "price",
      "sku",
      "categories",
      "newCategory",
      "modifiers",
      "newModifier",
      "searchPlaceholder",
      "emptyText",
      "createSuccessToast",
      "updateSuccessToast",
      "deleteSuccessToast",
      "deleteConfirmTitle",
      "deleteConfirmDescription",
      "emptyStateCatalogTitle",
      "emptyStateCatalogDescription",
      "emptyStateOrdersTitle",
      "emptyStateOrdersDescription",
      "notificationConfirmedTitle",
      "notificationConfirmedBody",
      "themeClass",
    ];

    const entries = Object.entries(NICHE_DICTIONARY_REGISTRY);
    expect(entries.length).toBeGreaterThanOrEqual(33);

    for (const [nicheKey, terms] of entries) {
      for (const termKey of ALL_KEYS) {
        const val = (terms as Record<string, unknown>)[termKey];
        expect(typeof val, `${nicheKey}.${termKey} deve ser string`).toBe("string");
        expect(String(val).trim().length, `${nicheKey}.${termKey} não pode estar vazio`).toBeGreaterThan(0);
      }
    }
  });

  it("2.4b: Objetos store com primary_niche_id/settings/segment resolvem dicionário, semântica, ad-engine e manifesto sem vazamento de varejo", () => {
    const specializedNiches = [
      { key: "jobs", expectedClient: "Candidato / Talento", forbidGenericRetailItem: true },
      { key: "news", expectedClient: "Leitor / Assinante", forbidGenericRetailItem: true },
      { key: "rental", expectedClient: "Locatário", forbidGenericRetailItem: true },
      { key: "creator", expectedClient: "Aluno / Seguidor", forbidGenericRetailItem: true },
      { key: "tourism", expectedClient: "Viajante", forbidGenericRetailItem: true },
      { key: "gastronomy", expectedClient: "Cliente / Mesa", forbidGenericRetailItem: true },
      { key: "legal", expectedClient: "Cliente / Assistido", forbidGenericRetailItem: true },
      { key: "healthcare", expectedClient: "Paciente", forbidGenericRetailItem: true },
      { key: "education", expectedClient: "Aluno / Responsável", forbidGenericRetailItem: true },
      { key: "real_estate", expectedClient: "Inquilino / Comprador", forbidGenericRetailItem: true },
      { key: "events", expectedClient: NICHE_DICTIONARY_REGISTRY.events.client, forbidGenericRetailItem: true },
      { key: "organizations", expectedClient: "Associado / Membro", forbidGenericRetailItem: true },
      { key: "dental", expectedClient: NICHE_DICTIONARY_REGISTRY.dental.client, forbidGenericRetailItem: true },
      { key: "psychology", expectedClient: NICHE_DICTIONARY_REGISTRY.psychology.client, forbidGenericRetailItem: true },
      { key: "vet_petshop", expectedClient: NICHE_DICTIONARY_REGISTRY.vet_petshop.client, forbidGenericRetailItem: true },
      { key: "beauty_salon", expectedClient: NICHE_DICTIONARY_REGISTRY.beauty_salon.client, forbidGenericRetailItem: true },
      { key: "barbershop", expectedClient: NICHE_DICTIONARY_REGISTRY.barbershop.client, forbidGenericRetailItem: true },
      { key: "aesthetics_clinic", expectedClient: NICHE_DICTIONARY_REGISTRY.aesthetics_clinic.client, forbidGenericRetailItem: true },
      { key: "wholesale", expectedClient: NICHE_DICTIONARY_REGISTRY.wholesale.client, forbidGenericRetailItem: false },
      { key: "tech_repair", expectedClient: NICHE_DICTIONARY_REGISTRY.tech_repair.client, forbidGenericRetailItem: true },
      { key: "pharmacy", expectedClient: NICHE_DICTIONARY_REGISTRY.pharmacy.client, forbidGenericRetailItem: true },
      { key: "accounting", expectedClient: NICHE_DICTIONARY_REGISTRY.accounting.client, forbidGenericRetailItem: true },
    ];

    for (const spec of specializedNiches) {
      const storeByPrimary = { primary_niche_id: spec.key, name: "Loja Teste" };
      const storeBySettings = { settings: { niche: spec.key }, name: "Loja Teste" };

      const trPrimary = getNicheTranslation(storeByPrimary);
      const trSettings = getNicheTranslation(storeBySettings);
      const semPrimary = getNicheSemantics(storeByPrimary);

      expect(trPrimary.terms.client, `primary_niche_id=${spec.key}`).toBe(spec.expectedClient);
      expect(trSettings.terms.client, `settings.niche=${spec.key}`).toBe(spec.expectedClient);
      expect(semPrimary.nicheId, `semantics para ${spec.key}`).toBe(spec.key);
      expect(getNicheManifest(spec.key).id).toBeTruthy();

      if (spec.forbidGenericRetailItem) {
        expect(trPrimary.terms.item).not.toBe("Produto");
        expect(getNicheLabel(spec.key, "product_singular")).not.toBe("Produto");
      }
    }

    // Kanban cubertura completa das 22 taxonomias
    expect(Object.keys(KANBAN_NICHE_TAXONOMIES).length).toBeGreaterThanOrEqual(22);
    for (const unifiedId of Object.keys(UNIFIED_NICHE_SPECS)) {
      expect(KANBAN_NICHE_TAXONOMIES[unifiedId as keyof typeof KANBAN_NICHE_TAXONOMIES]).toBeDefined();
    }
  });

  it("2.4c: Sidebar operacional (workspace-navigation) e especificações públicas (NicheSpecificationsDisplay) mantêm isolamento estrito", () => {
    for (const isolatedNiche of ["tourism", "law_firm", "education", "jobs", "news", "events"]) {
      const sidebar = getSidebarConfig({ primary_niche_id: isolatedNiche } as any);
      const groupIds = sidebar.map((g) => g.id);
      expect(groupIds, `${isolatedNiche} não deve exibir KDS/gastro-orders`).not.toContain("gastro-orders");
      expect(groupIds, `${isolatedNiche} não deve exibir gastro-catalog`).not.toContain("gastro-catalog");
      if (isolatedNiche !== "tourism") {
        expect(groupIds, `${isolatedNiche} não deve exibir frota turística`).not.toContain("tourism-fleet");
      }
    }

    const polluted = {
      bedrooms: 4,
      mileage: 55000,
      plate_end: "9",
      destination: "Gramado",
      salary_range: "R$ 6.000",
      ticket_tiers: [{ name: "VIP", price_cents: 12000 }],
    };

    const jobsHtml = renderToStaticMarkup(
      React.createElement(NicheSpecificationsDisplay, {
        nicheId: "jobs",
        attributes: polluted,
      }),
    );
    expect(jobsHtml).not.toContain("Quilometragem");
    expect(jobsHtml).not.toContain("Final da Placa");
    expect(jobsHtml).not.toContain("Quartos");

    const realEstateHtml = renderToStaticMarkup(
      React.createElement(NicheSpecificationsDisplay, {
        nicheId: "real_estate",
        attributes: polluted,
      }),
    );
    expect(realEstateHtml).toContain("Quartos");
    expect(realEstateHtml).not.toContain("Quilometragem");
    expect(realEstateHtml).not.toContain("Final da Placa");
  });
});
