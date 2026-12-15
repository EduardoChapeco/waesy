import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetOnboardingStatus = vi.fn();
const mockLoaderData = vi.fn();
const mockRouterInvalidate = vi.fn();

const { createSmartModuleMock } = vi.hoisted(() => ({
  createSmartModuleMock: (overrides: Record<string, any> = {}) =>
    new Proxy(overrides, {
      get(target, prop) {
        if (prop === "__esModule") return true;
        if (prop === "default") return overrides.default ?? target;
        if (prop === "then" || typeof prop === "symbol") return undefined;
        if (prop in target) return target[prop as any];
        return () => null;
      },
      has(target, prop) {
        if (prop === "__esModule" || prop === "default" || prop in target) return true;
        return typeof prop === "string";
      },
      getOwnPropertyDescriptor(target, prop) {
        if (prop === "then" || typeof prop === "symbol") {
          return undefined;
        }
        return {
          configurable: true,
          enumerable: true,
          writable: true,
          value: prop in target ? target[prop as any] : () => null,
        };
      },
    }),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: (_path: string) => (config: any) => ({
    ...config,
    options: config,
    useLoaderData: () => mockLoaderData(),
  }),
  Link: ({ children, to, ...rest }: any) => React.createElement("a", { href: to, ...rest }, children),
  useRouter: () => ({ invalidate: mockRouterInvalidate }),
}));

vi.mock("lucide-react", () =>
  new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === "__esModule") return true;
        if (prop === "then" || typeof prop === "symbol") return undefined;
        return () => React.createElement("span", { "data-icon": String(prop) });
      },
      has(_t, prop) {
        return prop === "__esModule" || typeof prop === "string";
      },
      getOwnPropertyDescriptor(_t, prop) {
        if (prop === "then" || typeof prop === "symbol") return undefined;
        return {
          configurable: true,
          enumerable: true,
          writable: true,
          value: () => React.createElement("span", { "data-icon": String(prop) }),
        };
      },
    },
  ),
);

vi.mock("@/services/onboarding.functions", () =>
  createSmartModuleMock({
    getOnboardingStatus: (...args: any[]) => mockGetOnboardingStatus(...args),
  }),
);

vi.mock("@/components/onboarding/magic-onboarding-card", () =>
  createSmartModuleMock({
    MagicOnboardingCard: () => React.createElement("div", { "data-testid": "magic-onboarding" }),
  }),
);

vi.mock("@/lib/niches/niche-ssot", () =>
  createSmartModuleMock({
    getUnifiedNicheSpec: () => ({
      id: "retail",
      onboardingBlueprint: {
        badgeLabel: "Ativação de Varejo",
        title: "Ativação da Loja",
        subtitle: "Configure catálogo e formas de pagamento.",
        multimodalTitle: "Importação Documental",
        multimodalDescription: "Importe catálogo a partir de arquivo.",
        stepsSectionTitle: "Etapas de Configuração",
      },
    }),
  }),
);

describe("M4 Onboarding Contract & Error Propagation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("retorna loadError explícito (sem estado falso de 0%) quando getOnboardingStatus falha", async () => {
    mockGetOnboardingStatus.mockRejectedValue(new Error("Supabase connection refused"));
    const { Route } = await import("../workspace.onboarding.index");

    const loaderRes = await (Route as any).options.loader();
    expect(loaderRes.onboarding).toBeNull();
    expect(loaderRes.loadError).toContain("Supabase connection refused");

    mockLoaderData.mockReturnValue(loaderRes);
    const Comp = (Route as any).options.component;
    const html = renderToStaticMarkup(React.createElement(Comp));

    expect(html).toContain("Erro ao carregar checklist de ativação");
    expect(html).toContain("Supabase connection refused");
    expect(html).not.toContain("0%");
  });

  it("retorna loadError quando todas as etapas retornam technical_error", async () => {
    mockGetOnboardingStatus.mockResolvedValue({
      steps: [
        { id: "profile", category: "fundamentos", label: "Perfil", description: "Desc", status: "technical_error", targetRoute: "/workspace/configuracoes" },
        { id: "first_product", category: "catalogo", label: "Produto", description: "Desc", status: "technical_error", targetRoute: "/workspace/catalogo" },
      ],
      totalSteps: 2,
      completedSteps: 0,
      partiallyConfiguredSteps: 0,
      progressPercentage: 0,
      isStoreReadyToSell: false,
    });

    const { Route } = await import("../workspace.onboarding.index");
    const loaderRes = await (Route as any).options.loader();
    expect(loaderRes.onboarding).toBeNull();
    expect(loaderRes.loadError).toContain("banco de dados");
  });

  it("diferencia etapa com technical_error de Pendente na renderização parcial", async () => {
    const partialData = {
      steps: [
        {
          id: "profile",
          category: "fundamentos",
          label: "Perfil e Dados da Loja",
          description: "Nome e contato",
          status: "completed",
          targetRoute: "/workspace/configuracoes",
          details: "Perfil completo",
        },
        {
          id: "shipping",
          category: "fundamentos",
          label: "Tabelas de Frete",
          description: "Opções de envio",
          status: "technical_error",
          targetRoute: "/workspace/logistica/tabelas",
          details: "Timeout RLS",
        },
      ],
      totalSteps: 2,
      completedSteps: 1,
      partiallyConfiguredSteps: 0,
      progressPercentage: 50,
      isStoreReadyToSell: false,
      storeCategory: "retail",
    };

    mockGetOnboardingStatus.mockResolvedValue(partialData);
    const { Route } = await import("../workspace.onboarding.index");
    const loaderRes = await (Route as any).options.loader();
    expect(loaderRes.loadError).toBeNull();

    mockLoaderData.mockReturnValue(loaderRes);
    const Comp = (Route as any).options.component;
    const html = renderToStaticMarkup(React.createElement(Comp));

    expect(html).toContain("50%");
    expect(html).toContain("Concluído");
    expect(html).toContain("Erro");
    expect(html).toContain("Timeout RLS");
    expect(html).not.toContain("1-Clique");
    expect(html).not.toContain("Cortex 360 + IBGE");
    expect(html).not.toContain("font-black");
  });

  it("elimina font-black/font-extrabold, bordas literais e mantém rollback atômico no BFF", () => {
    const m4UiFiles = [
      "src/routes/workspace.onboarding.index.tsx",
      "src/components/onboarding/magic-onboarding-card.tsx",
      "src/components/onboarding/fast-company-onboarding.tsx",
      "src/routes/_store.criar-negocio.tsx",
      "src/routes/_store.criar-negocio.avancado.tsx",
    ];

    for (const relPath of m4UiFiles) {
      const content = fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
      expect(content).not.toContain("font-black");
      expect(content).not.toContain("font-extrabold");
      expect(content).not.toContain("border-black");
    }

    const provisionFn = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/onboarding.functions.ts"),
      "utf8",
    );
    expect(provisionFn).toContain('from("organizations").delete().eq("id", org.id)');
    expect(provisionFn).toContain('from("stores").delete().eq("id", store.id)');

    const fastRegisterFn = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/company-mvp.functions.ts"),
      "utf8",
    );
    expect(fastRegisterFn).toContain('from("organizations").delete().eq("id", org.id)');
    expect(fastRegisterFn).toContain('from("stores").delete().eq("id", store.id)');
  });

  it("mapeia targetRoute com deep-links ?tab= para checkout, contato, horarios, politicas e vitrine via SSOT de nichos", async () => {
    const { parseOnboardingTargetRoute } = await import("../workspace.onboarding.index");
    const { getNicheOnboardingStepBlueprints } = await vi.importActual<
      typeof import("@/lib/niches/niche-ssot")
    >("@/lib/niches/niche-ssot");

    expect(parseOnboardingTargetRoute("/workspace/configuracoes?tab=checkout")).toEqual({
      to: "/workspace/configuracoes",
      search: { tab: "checkout" },
    });
    expect(parseOnboardingTargetRoute("/workspace/configuracoes?tab=contato")).toEqual({
      to: "/workspace/configuracoes",
      search: { tab: "contato" },
    });
    expect(parseOnboardingTargetRoute("/workspace/turismo/fornecedores")).toEqual({
      to: "/workspace/turismo/fornecedores",
    });

    const tourismRoutes = getNicheOnboardingStepBlueprints("tourism").map((s) => s.targetRoute);
    const gastroRoutes = getNicheOnboardingStepBlueprints("gastronomy").map((s) => s.targetRoute);

    expect(tourismRoutes).toContain("/workspace/configuracoes?tab=checkout");
    expect(tourismRoutes).toContain("/workspace/configuracoes?tab=contato");
    expect(tourismRoutes).toContain("/workspace/configuracoes?tab=politicas");
    expect(tourismRoutes).toContain("/workspace/configuracoes?tab=vitrine");
    expect(tourismRoutes).toContain("/workspace/turismo/fornecedores");
    expect(gastroRoutes).toContain("/workspace/configuracoes?tab=horarios");
    expect(gastroRoutes).toContain("/workspace/configuracoes?tab=entrega");

    const tourismPoliciesStep = getNicheOnboardingStepBlueprints("tourism").find(
      (s) => s.id === "policies",
    );
    expect(tourismPoliciesStep?.label).toBe("Políticas de Viagem & Embarque ANAC");
    expect(tourismPoliciesStep?.targetRoute).toBe("/workspace/configuracoes?tab=politicas");
  });

  it("agrupa etapas por fase e distingue estados Parcial e Bloqueado na UI", async () => {
    mockLoaderData.mockReturnValue({
      onboarding: {
        storeId: "store-tur-1",
        storeCategory: "tourism",
        storeName: "Agência Horizonte",
        totalSteps: 3,
        completedSteps: 1,
        partiallyConfiguredSteps: 1,
        progressPercentage: 50,
        isStoreReadyToSell: false,
        steps: [
          {
            id: "profile",
            category: "fundamentos",
            label: "Perfil e Dados da Agência",
            description: "Dados básicos",
            status: "completed",
            targetRoute: "/workspace/configuracoes?tab=vitrine",
          },
          {
            id: "address",
            category: "fundamentos",
            label: "Localização da Agência",
            description: "Endereço",
            status: "partially_configured",
            targetRoute: "/workspace/configuracoes?tab=contato",
          },
          {
            id: "policies",
            category: "operacao",
            label: "Políticas de Viagem & Embarque ANAC",
            description: "ANAC e cancelamento",
            status: "locked",
            targetRoute: "/workspace/configuracoes?tab=politicas",
          },
        ],
      },
      loadError: null,
    });

    const { Route } = await import("../workspace.onboarding.index");
    const Comp = (Route as any).options.component;
    const html = renderToStaticMarkup(React.createElement(Comp));

    expect(html).toContain("Fundamentos da Empresa");
    expect(html).toContain("Operação &amp; Regras");
    expect(html).toContain("Parcial");
    expect(html).toContain("Bloqueado");
    expect(html).toContain("Completar");
  });

  it("preserva campos de políticas existentes em _savePolicies e reconhece gateway/métodos manuais em store_payment", () => {
    const storeFunctions = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/store.functions.ts"),
      "utf8",
    );
    expect(storeFunctions).toContain("boarding_rules");
    expect(storeFunctions).toContain("...prevPolicies");

    const onboardingFunctions = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/onboarding.functions.ts"),
      "utf8",
    );
    expect(onboardingFunctions).toContain('payment_processing_mode === "platform_gateway"');
    expect(onboardingFunctions).toContain("manual_payment_methods");
    expect(onboardingFunctions).toContain("p?.boarding_rules");
    expect(onboardingFunctions).toContain("tourism_contract_clauses");
    expect(onboardingFunctions).toContain("customer_price_table_assignments");
    expect(onboardingFunctions).toContain("sales_routes");

    const proposalFunctions = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/travel-proposal.functions.ts"),
      "utf8",
    );
    expect(proposalFunctions).toContain("p.boarding_rules");
    expect(proposalFunctions).toContain("p.quotation_policy");
    expect(proposalFunctions).toContain("mapStorePoliciesToProposalPolicyConfig");

    const settingsRoute = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.configuracoes.index.tsx"),
      "utf8",
    );
    expect(settingsRoute).toContain("notifyOnboardingProgressUpdated");

    const suppliersRoute = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.turismo.fornecedores.tsx"),
      "utf8",
    );
    expect(suppliersRoute).toContain("notifyOnboardingProgressUpdated");

    const propagatedModules = [
      "src/components/branded-app/branded-app-workspace-editor.tsx",
      "src/routes/workspace.catalogo.categorias.novo.tsx",
      "src/components/tourism/contract/agency-clauses-editor-modal.tsx",
      "src/components/admin/catalog/product-editor/use-product-editor.ts",
      "src/routes/workspace.agenda.servicos.index.tsx",
      "src/routes/workspace.eventos.index.tsx",
      "src/routes/workspace.logistica.tabelas.tsx",
      "src/routes/workspace.estoque.index.tsx",
    ];
    for (const relPath of propagatedModules) {
      const src = fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
      expect(src).toContain("notifyOnboardingProgressUpdated");
    }
  });
});
