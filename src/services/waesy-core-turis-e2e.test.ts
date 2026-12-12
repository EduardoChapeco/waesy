import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  buildExecutiveHandoffSummary,
  extractDossierDeterministically,
  isTrivialChatNoise,
  searchSelectiveStoreRagMemory,
} from "./whatsapp-memory-layers.server";
import {
  renderHybridTemplateForProvider,
  resolveHybridTemplateBySlug,
} from "@/lib/whatsapp-hybrid-templates";
import { resolveDestinationTravelRequirements } from "./travel-advisor-enrichment.server";
import { splitWhatsAppReplyNaturally } from "./whatsapp-ai-orchestrator.server";

describe("Waesy Core + Turis E2E — Memória 3 Camadas, Advisor, P0s e Anti-Hardcode", () => {
  it("extrai Ficha Estruturada Viva (demanda, orçamento, limitações, oportunidades e comandos) sem dados inventados", () => {
    const { dossier, changed } = extractDossierDeterministically(
      "Olá! Queremos viajar saindo de Chapecó para Cancún dia 15/07 até 22/07, somos 2 adultos e uma criança de 6 anos. É nossa lua de mel, orçamento até R$ 18.000 e quero parcelar em 10x. Minha mãe tem mobilidade reduzida. Manda em PDF.",
      null,
      "tourism",
    );

    expect(changed).toBe(true);
    expect(dossier.demanda.origem).toBe("Chapecó");
    expect(dossier.demanda.destinos).toContain("Cancún");
    expect(dossier.demanda.data_ida).toBe("15/07");
    expect(dossier.demanda.data_volta).toBe("22/07");
    expect(dossier.demanda.adultos).toBe(2);
    expect(dossier.demanda.criancas_idades).toContain(6);
    expect(dossier.orcamento.teto_centavos).toBe(1800000);
    expect(dossier.orcamento.forma_pagamento).toBe("10X");
    expect(dossier.limitacoes.some((l) => l.includes("mobilidade reduzida"))).toBe(true);
    expect(dossier.oportunidades.some((o) => o.includes("Data comemorativa"))).toBe(true);
    expect(dossier.comandos_detectados).toContain("enviar_pdf_ou_imagem");
    expect(dossier.comandos_detectados).toContain("pagamento_10x");
  });

  it("filtra ruído trivial de chat para economizar RAG/tokens", () => {
    expect(isTrivialChatNoise("oi")).toBe(true);
    expect(isTrivialChatNoise("Bom dia!")).toBe(true);
    expect(isTrivialChatNoise("ok")).toBe(true);
    expect(isTrivialChatNoise("Quero cotação para Orlando em outubro")).toBe(false);
  });

  it("resolve requisitos de visto, vacina e recomendações proativas por destino", async () => {
    const fakeFetch = async () =>
      new Response(JSON.stringify({ results: [] }), { status: 200 }) as unknown as Response;

    const cancun = await resolveDestinationTravelRequirements({
      destination: "Cancún",
      fetchImpl: fakeFetch as typeof fetch,
    });
    expect(cancun.vaccineRequirement).toContain("Febre Amarela");
    expect(cancun.proactiveRecommendations.length).toBeGreaterThan(0);

    const paris = await resolveDestinationTravelRequirements({
      destination: "Paris, França",
      fetchImpl: fakeFetch as typeof fetch,
    });
    expect(paris.visaRequirement).toContain("Schengen");
    expect(paris.proactiveRecommendations.some((r) => r.includes("EUR 30.000"))).toBe(true);
  });

  it("gera Resumo Executivo de Handoff estruturado e quebra respostas longas naturalmente", () => {
    const { dossier } = extractDossierDeterministically("Viagem para Gramado com 3 adultos.");
    const summary = buildExecutiveHandoffSummary({
      leadName: "Maria Silva",
      phone: "49999887766",
      nicheId: "tourism",
      priority: "high",
      targetDepartment: "vendas",
      summaryReason: "Cliente pediu emissão imediata",
      dossier,
      sondagemPct: 75,
      crmProposalStatus: "draft",
      quotesConsulted: ["Gramado Resort R$ 4.200"],
      recentHighlights: ["Cliente: Quero confirmar para julho"],
    });

    expect(summary.leadName).toBe("Maria Silva");
    expect(summary.quotesConsulted).toHaveLength(1);
    expect(summary.recommendedNextAction.length).toBeGreaterThan(10);

    const longReply = [
      "Encontrei três ótimas opções para a sua viagem em família para Gramado com café da manhã incluso.",
      "A primeira opção fica bem no centro, com fácil acessibilidade para caminhar até a Rua Coberta.",
      "Também incluí o transfer privativo do aeroporto de Porto Alegre e o seguro viagem completo.",
      "Posso te enviar o card visual com o resumo e o link interativo da proposta agora?",
    ].join("\n\n");
    const chunks = splitWhatsAppReplyNaturally(longReply);
    expect(chunks.length).toBe(4);
  });

  it("garante ausência de regressões P0 (hardcodes, boleto->cartão, hold sintético, /brand-logo.png, N+1 e RBAC)", () => {
    const orch = fs.readFileSync(path.resolve("src/services/whatsapp-ai-orchestrator.server.ts"), "utf8");
    expect(orch).not.toContain("adults: 2");
    expect(orch).not.toContain("latestMessageText.slice(0, 60)");
    expect(orch).toContain("loadAndCompactThreeLayerMemory");
    expect(orch).toContain("resolveDestinationTravelRequirements");

    const pay = fs.readFileSync(path.resolve("src/services/payment.functions.ts"), "utf8");
    expect(pay).toContain('method === "boleto" ? "boleto" : "credit_card"');

    const wooba = fs.readFileSync(path.resolve("src/services/travel-wooba-connector.service.ts"), "utf8");
    expect(wooba).not.toContain("hold_bus_${Date.now()}");

    const prop = fs.readFileSync(path.resolve("src/services/travel-proposal.functions.ts"), "utf8");
    expect(prop).not.toContain('return { url: "/brand-logo.png" }');
    expect(prop).toContain("renderProposalCardPngServer");
    expect(prop).toContain('"Steel-Api-Key"');
    expect(prop).not.toContain("for (const pid of data.proposalIds)");

    const reac = fs.readFileSync(path.resolve("src/services/travel-reaccommodation.functions.ts"), "utf8");
    expect(reac).toContain("assertStoreAccess(identity, undefined, effectiveStoreId)");

    const omni = fs.readFileSync(path.resolve("src/components/builder/OmniPageRenderer.tsx"), "utf8");
    expect(omni).toContain("collectClientAttribution");

    const bridge = fs.readFileSync(path.resolve("src/services/classifieds-workspace-bridge.functions.ts"), "utf8");
    expect(bridge).toContain("assertStoreAccess");
  });

  it("roteia Templates Híbridos: Meta Cloud API (HSM) vs Evolution/WaSender (Texto)", () => {
    const tpl = resolveHybridTemplateBySlug("proposal_ready");
    expect(tpl).not.toBeNull();

    const meta = renderHybridTemplateForProvider({
      template: tpl!,
      provider: "meta_cloud_api",
      variables: {
        nome: "Ana",
        titulo: "Cancún All Inclusive",
        link: "https://waesy.com.br/proposta/prop_123",
      },
    });
    expect(meta.mode).toBe("meta_template");
    if (meta.mode === "meta_template") {
      expect(meta.template.name).toBe("waesy_proposal_ready");
      expect(meta.template.components[0]?.parameters.map((p) => p.text)).toEqual([
        "Ana",
        "Cancún All Inclusive",
        "https://waesy.com.br/proposta/prop_123",
      ]);
    }

    const evo = renderHybridTemplateForProvider({
      template: tpl!,
      provider: "evolution_api",
      variables: {
        nome: "Ana",
        titulo: "Cancún All Inclusive",
        link: "https://waesy.com.br/proposta/prop_123",
      },
    });
    expect(evo.mode).toBe("text");
    expect(evo.renderedText).toContain("Olá, Ana!");
    expect(evo.renderedText).toContain("https://waesy.com.br/proposta/prop_123");
    expect(evo.renderedText).not.toContain("{{");
  });

  it("garante isolamento estrito cross-thread/cross-lead no RAG seletivo e debounce/lock por thread_id", async () => {
    const fakeRows = [
      {
        memory_domain: "ocr_quote",
        thread_id: "thread-A",
        lead_id: "lead-A",
        content: "Orçamento confidencial Cancún R$ 15.000 para Lead A",
      },
      {
        memory_domain: "catalog",
        thread_id: null,
        lead_id: null,
        content: "Pacote oficial Cancún All Inclusive com saída Chapecó",
      },
    ];

    const fakeDb = {
      from: () => ({
        select: () => ({
          eq: () => ({
            in: () => ({
              order: () => ({
                limit: async () => ({ data: fakeRows, error: null }),
              }),
            }),
          }),
        }),
      }),
    } as any;

    const resultsThreadB = await searchSelectiveStoreRagMemory(fakeDb, {
      storeId: "store-1",
      threadId: "thread-B",
      leadId: "lead-B",
      queryText: "orçamento cancún",
    });

    expect(resultsThreadB.some((r) => r.includes("Lead A"))).toBe(false);
    expect(resultsThreadB.some((r) => r.includes("[catalog]"))).toBe(true);

    const runtimeSrc = fs.readFileSync(path.resolve("src/services/whatsapp-automation-runtime.server.ts"), "utf8");
    expect(runtimeSrc).toContain("ai_processing_lock_until");
    expect(runtimeSrc).toContain("burst_debounce_ms");
    expect(runtimeSrc).toContain("pendingCustomerLines");
  });

  it("passa contrato camelCase tipado para executeMultiProviderSearch e entrega share de proposta sem entidades HTML", () => {
    const toolsSrc = fs.readFileSync(path.resolve("src/services/whatsapp-ai-agent-tools.server.ts"), "utf8");
    expect(toolsSrc).toContain("executeMultiProviderSearch({");
    expect(toolsSrc).toContain("agencyId: input.storeId");
    expect(toolsSrc).toContain("productType,");
    expect(toolsSrc).toContain("destinationIata: cleanDest");
    expect(toolsSrc).toContain("adultsCount,");
    expect(toolsSrc).not.toContain("(executeMultiProviderSearch as any)(");

    const shareModalSrc = fs.readFileSync(
      path.resolve("src/components/tourism/studio/proposal-share-whatsapp-modal.tsx"),
      "utf8",
    );
    expect(shareModalSrc).not.toContain("&rarr;");
    expect(shareModalSrc).toContain("/card");
  });
});
