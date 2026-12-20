import { describe, expect, it } from "vitest";
import {
  checkStoreVerticalAccess,
  resolveTargetVerticalFromPath,
} from "@/lib/architecture/vertical-entitlement";
import {
  getScopedCommercialModulesForStore,
  isStoreModuleActive,
} from "@/lib/architecture/module-plan-governance";
import {
  canAccessWorkspaceGroup,
} from "@/lib/multi-brand-engine";
import {
  getNicheSemantics,
  isFoodDeliveryNiche,
  isPhysicalLogisticsNiche,
  isServicesLikeNiche,
  isTourismNiche,
  NICHE_SEMANTICS_REGISTRY,
} from "@/lib/niches/niche-semantics";
import {
  getOrderedCategoriesForNiche,
  isBuilderCategoryAllowedForNiche,
  isBuilderSubcategoryAllowedForNiche,
} from "@/components/admin/builder/builder-add-panel-3col";

describe("Isolamento Completo de Verticais, Planos, Semântica e Builders", () => {
  const barbershopStore = {
    id: "store-barber-1",
    name: "Barbearia Navalha",
    primary_niche_id: "barbershop",
    segment: "barbershop",
    plan_tier: "professional",
    vertical_sku: "waesy_barbershop",
    enabled_modules: ["module_omnichannel_whatsapp"],
  };

  const barbershopUltraBasicStore = {
    id: "store-barber-ub",
    name: "Barbearia Básica",
    primary_niche_id: "barbershop",
    plan_tier: "ultra_basic",
  };

  const gastronomyStore = {
    id: "store-gastro-1",
    name: "Pizzaria Forno",
    primary_niche_id: "gastronomy",
    plan_tier: "professional",
    vertical_sku: "waesy_gastro_delivery",
  };

  const realEstateStore = {
    id: "store-re-1",
    name: "Imobiliária Horizonte",
    primary_niche_id: "real_estate",
    plan_tier: "professional",
    vertical_sku: "waesy_real_estate",
  };

  const tourismStore = {
    id: "store-tur-1",
    name: "Agência Horizonte",
    primary_niche_id: "tourism",
    plan_tier: "enterprise",
    vertical_sku: "waesy_tourism_pro",
  };

  describe("1. Isolamento Zero-Trust de Rotas por Vertical", () => {
    it("bloqueia barbearia de rotas de delivery, cozinha, frota, expedição, turismo e imóveis", () => {
      const blockedPaths = [
        "/workspace/pdv/cozinha",
        "/workspace/pdv/comandas",
        "/workspace/pedidos/tempo-preparo",
        "/workspace/pedidos/frota",
        "/workspace/pedidos/entregadores",
        "/workspace/pedidos/expedicao",
        "/workspace/pedidos/trocas",
        "/workspace/logistica/pudo",
        "/workspace/conteudo/receitas",
        "/workspace/turismo",
        "/workspace/advocacia",
        "/workspace/imoveis/manutencoes",
      ];

      for (const pathname of blockedPaths) {
        const result = checkStoreVerticalAccess(barbershopStore, { pathname });
        expect(result.allowed, `Path ${pathname} deveria estar bloqueado para barbearia`).toBe(false);
      }
    });

    it("libera agenda, pacotes, catálogo, PDV e atendimento para barbearia com plano ativo", () => {
      const allowedPaths = [
        "/workspace",
        "/workspace/agenda",
        "/workspace/agenda/servicos",
        "/workspace/pacotes",
        "/workspace/catalogo/produtos",
        "/workspace/pdv",
        "/workspace/pedidos",
        "/workspace/atendimento",
        "/workspace/crm",
      ];

      for (const pathname of allowedPaths) {
        const result = checkStoreVerticalAccess(barbershopStore, { pathname });
        expect(result.allowed, `Path ${pathname} deveria estar liberado para barbearia`).toBe(true);
      }
    });

    it("libera catálogo, agenda e atendimento para imobiliária dedicada sem bloquear a própria vertical", () => {
      expect(checkStoreVerticalAccess(realEstateStore, { pathname: "/workspace/catalogo/produtos" }).allowed).toBe(true);
      expect(checkStoreVerticalAccess(realEstateStore, { pathname: "/workspace/imoveis/manutencoes" }).allowed).toBe(true);
      expect(checkStoreVerticalAccess(realEstateStore, { pathname: "/workspace/agenda" }).allowed).toBe(true);
      expect(checkStoreVerticalAccess(realEstateStore, { pathname: "/workspace/atendimento" }).allowed).toBe(true);
      expect(checkStoreVerticalAccess(realEstateStore, { pathname: "/workspace/pdv/cozinha" }).allowed).toBe(false);
    });

    it("libera gastronomia em KDS, receitas, frota e tempo-preparo", () => {
      expect(checkStoreVerticalAccess(gastronomyStore, { pathname: "/workspace/pdv/cozinha" }).allowed).toBe(true);
      expect(checkStoreVerticalAccess(gastronomyStore, { pathname: "/workspace/conteudo/receitas" }).allowed).toBe(true);
      expect(checkStoreVerticalAccess(gastronomyStore, { pathname: "/workspace/pedidos/frota" }).allowed).toBe(true);
      expect(checkStoreVerticalAccess(gastronomyStore, { pathname: "/workspace/pedidos/tempo-preparo" }).allowed).toBe(true);
      expect(resolveTargetVerticalFromPath("/workspace/pedidos/tempo-preparo")).toBe("gastronomy");
    });
  });

  describe("2. Governança de Planos e Módulos Comerciais sem Vazamento", () => {
    it("nunca ativa module_tourism_studio ou module_food_delivery para barbearia", () => {
      expect(isStoreModuleActive(barbershopStore, "module_tourism_studio")).toBe(false);
      expect(isStoreModuleActive(barbershopUltraBasicStore, "module_food_delivery")).toBe(false);
      expect(isStoreModuleActive(barbershopStore, "module_omnichannel_whatsapp")).toBe(true);
    });

    it("getScopedCommercialModulesForStore não vaza Turismo ou Delivery de Comida para barbearia", () => {
      const scopedIds = getScopedCommercialModulesForStore(barbershopStore).map((m) => m.id);
      expect(scopedIds).not.toContain("module_tourism_studio");
      expect(scopedIds).not.toContain("module_food_delivery");
      expect(scopedIds).toContain("module_omnichannel_whatsapp");
    });

    it("cobre grupos canônicos de sidebar em canAccessWorkspaceGroup para planos Starter/Pro", () => {
      const starterBarber = { ...barbershopStore, plan_tier: "starter" };
      expect(canAccessWorkspaceGroup(starterBarber, "activation")).toBe(true);
      expect(canAccessWorkspaceGroup(starterBarber, "commercial")).toBe(true);
      expect(canAccessWorkspaceGroup(starterBarber, "logistics-services")).toBe(true);
      expect(canAccessWorkspaceGroup(starterBarber, "vitrine-content")).toBe(true);
      expect(canAccessWorkspaceGroup(starterBarber, "marketing-strategy")).toBe(true);
    });
  });

  describe("3. Biblioteca Semântica e Classificadores de Nicho", () => {
    it("classifica corretamente barbearia, salão e clínicas como serviços e não-delivery", () => {
      for (const niche of ["barbershop", "beauty_salon", "aesthetics_clinic", "healthcare", "dental", "psychology", "services"]) {
        const sem = getNicheSemantics({ primary_niche_id: niche });
        expect(isServicesLikeNiche(sem)).toBe(true);
        expect(isFoodDeliveryNiche(sem)).toBe(false);
        expect(isPhysicalLogisticsNiche(sem)).toBe(false);
        expect(isTourismNiche(sem)).toBe(false);
      }
    });

    it("não possui links legados quebrados para /workspace/pedidos/gestor na semântica", () => {
      for (const sem of Object.values(NICHE_SEMANTICS_REGISTRY)) {
        expect(sem.primaryQuickAction?.path).not.toBe("/workspace/pedidos/gestor");
        expect(sem.secondaryQuickAction?.path).not.toBe("/workspace/pedidos/gestor");
      }
    });
  });

  describe("4. Isolamento de Builders por Nicho", () => {
    it("filtra categorias e blocos exclusivos no BuilderAddPanel3Col para barbearia", () => {
      const categories = getOrderedCategoriesForNiche("barbershop").map((c) => c.id);
      expect(categories).toContain("services");
      expect(categories).toContain("hero");
      expect(categories).not.toContain("gastronomy");
      expect(categories).not.toContain("tourism");
      expect(categories).not.toContain("real_estate");
      expect(categories).not.toContain("fashion");
      expect(isBuilderSubcategoryAllowedForNiche("blocos_viagem", "barbershop")).toBe(false);
      expect(isBuilderSubcategoryAllowedForNiche("blocos_jornalismo", "barbershop")).toBe(false);
      expect(isBuilderSubcategoryAllowedForNiche("blocos_negocios", "barbershop")).toBe(true);
    });

    it("filtra corretamente para gastronomia e turismo", () => {
      expect(isBuilderCategoryAllowedForNiche("gastronomy", "gastronomy")).toBe(true);
      expect(isBuilderCategoryAllowedForNiche("tourism", "gastronomy")).toBe(false);
      expect(isBuilderCategoryAllowedForNiche("services", "gastronomy")).toBe(false);

      expect(isBuilderCategoryAllowedForNiche("tourism", "tourism")).toBe(true);
      expect(isBuilderCategoryAllowedForNiche("gastronomy", "tourism")).toBe(false);
      expect(isBuilderSubcategoryAllowedForNiche("blocos_viagem", "tourism")).toBe(true);
      expect(tourismStore.primary_niche_id).toBe("tourism");
    });
  });
});
