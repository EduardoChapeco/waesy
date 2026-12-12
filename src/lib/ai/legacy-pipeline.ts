/**
 * legacy-pipeline.ts — Planejador estático legado (isolado de `ai-conversations.functions.ts`
 * para zerar contaminação @deprecated nos 10 callers ativos do Copilot ReAct).
 */

import type { AIActivityStep, ChatArtifactData, AiExecutionResult } from "@/lib/ai/copilot-types";

/**
 * @deprecated Utilize `executeAiCopilotPipeline` para chamadas reais ao banco e ao Gateway Soberano.
 */
export function resolveAiPipelineSteps(
  userPrompt: string,
  workingMemory: Record<string, any> = {},
): AiExecutionResult {
  const promptLower = userPrompt.toLowerCase();
  const now = new Date();
  const startTime = now.getTime();

  const steps: AIActivityStep[] = [];

  const step1Start = new Date(startTime).toISOString();
  steps.push({
    id: `step-1-${startTime}`,
    type: "database",
    label: "Consulta ao Catálogo e Registros da Loja",
    detail: "Consultando itens correspondentes e diretrizes locais",
    status: "completed",
    startedAt: step1Start,
    completedAt: new Date(startTime + 180).toISOString(),
    durationMs: 180,
    tokensUsed: 64,
  });

  let artifact: ChatArtifactData | undefined;
  let structuredPayload: Record<string, any> | undefined;
  let responseMessage = "";
  const updatedMemory: Record<string, any> = { ...workingMemory };

  if (promptLower.includes("proposta") || promptLower.includes("orçamento")) {
    steps.push({
      id: `step-2-${startTime}`,
      type: "skill",
      label: "Estruturação de Proposta Comercial",
      detail: "Organizando escopo, etapas de entrega e condições comerciais",
      status: "completed",
      startedAt: new Date(startTime + 185).toISOString(),
      completedAt: new Date(startTime + 420).toISOString(),
      durationMs: 235,
      tokensUsed: 210,
    });

    steps.push({
      id: `step-3-${startTime}`,
      type: "model",
      label: "Elaboração de Documento de Proposta",
      detail: "Organizando documento executivo pronto para consulta e exportação",
      status: "completed",
      startedAt: new Date(startTime + 425).toISOString(),
      completedAt: new Date(startTime + 750).toISOString(),
      durationMs: 325,
      tokensUsed: 380,
    });

    artifact = {
      id: crypto.randomUUID(),
      type: "proposal",
      title: "Proposta de Prestação de Serviços Comerciais",
      version: 1,
      totalVersions: 1,
      authorName: "Assessor Comercial Local",
      authorRole: "Consultoria Executiva",
      previewSummary:
        "Escopo detalhado de implementação, cronograma em 4 etapas e tabela de investimento com condições de pagamento.",
      data: {
        total_cents: 850000,
        currency: "BRL",
        validity_days: 15,
        milestones: [
          "Briefing e Diagnóstico",
          "Estruturação de Catálogo",
          "Homologação",
          "Go-Live",
        ],
      },
    };

    structuredPayload = {
      blocks: [
        {
          type: "commerce_quote",
          data: {
            quoteId: artifact.id,
            quoteNumber: "ORC-001",
            storeName: "Consultoria Comercial",
            status: "draft",
            totalCents: 850000,
            conditions: "Escopo em 4 etapas com entrega garantida e suporte.",
            validUntil: new Date(Date.now() + 15 * 86400000).toISOString(),
          },
        },
      ],
    };

    responseMessage =
      "Elaborei a proposta comercial completa conforme combinamos. O documento está disponível em anexo, pronto para você abrir no editor ou exportar em PDF.";
    updatedMemory.last_proposal_created = new Date().toISOString();
  } else if (
    promptLower.includes("landing") ||
    promptLower.includes("site") ||
    promptLower.includes("página")
  ) {
    steps.push({
      id: `step-2-${startTime}`,
      type: "skill",
      label: "Composição Visual da Página",
      detail: "Organizando seções: Destaque, Recursos, Produtos Locais e Contato",
      status: "completed",
      startedAt: new Date(startTime + 185).toISOString(),
      completedAt: new Date(startTime + 510).toISOString(),
      durationMs: 325,
      tokensUsed: 290,
    });

    artifact = {
      id: crypto.randomUUID(),
      type: "landing_page",
      title: "Landing Page Oficial do Produto",
      version: 1,
      totalVersions: 1,
      authorName: "Designer Especialista Local",
      authorRole: "Equipe de Criação",
      previewSummary:
        "Estrutura pronta com hero responsivo, grade de 3 colunas de produtos locais e rodapé com mapa de cobertura.",
      data: {
        theme: "apple-clean",
        blocksCount: 4,
        viewportTarget: "responsive",
      },
    };

    responseMessage =
      "Organizei a estrutura inicial da sua landing page (página de apresentação). O documento está disponível logo abaixo e você pode abrir diretamente no editor visual para personalizar.";
    updatedMemory.last_landing_page = artifact.title;
  } else if (
    promptLower.includes("planilha") ||
    promptLower.includes("tabela") ||
    promptLower.includes("métricas") ||
    promptLower.includes("caixa") ||
    promptLower.includes("vendas")
  ) {
    steps.push({
      id: `step-2-${startTime}`,
      type: "tool",
      label: "Análise de Indicadores Financeiros",
      detail: "Organizando fluxo de caixa, demonstrativo e projeção de receitas",
      status: "completed",
      startedAt: new Date(startTime + 185).toISOString(),
      completedAt: new Date(startTime + 420).toISOString(),
      durationMs: 235,
      tokensUsed: 195,
    });

    artifact = {
      id: crypto.randomUUID(),
      type: "spreadsheet",
      title: "Planilha de Métricas de Vendas e Fluxo de Caixa",
      version: 1,
      totalVersions: 1,
      authorName: "Consultor Financeiro Local",
      authorRole: "Equipe de Apoio Executivo",
      previewSummary:
        "Métricas consolidadas de entradas, saídas, margem e indicadores de desempenho.",
      data: {
        headers: ["Período", "Entradas (R$)", "Saídas (R$)", "Saldo Líquido (R$)", "Margem (%)"],
        rows: [
          ["Período 1 (Modelo)", "0,00", "0,00", "0,00", "0,0%"],
        ],
      },
    };

    responseMessage =
      "Gerei o modelo estrutural da planilha com as métricas financeiras. O artefato tabular pode ser preenchido ou exportado diretamente:";
    updatedMemory.last_spreadsheet_created = new Date().toISOString();
  } else if (
    promptLower.includes("comprar") ||
    promptLower.includes("carrinho") ||
    promptLower.includes("mercado") ||
    promptLower.includes("vestuário")
  ) {
    steps.push({
      id: `step-2-${startTime}`,
      type: "tool",
      label: "Consulta ao Catálogo de Produtos e Frete (search_catalog_products)",
      detail: "Conferindo produtos em estoque e estimando opções de entrega",
      status: "completed",
      startedAt: new Date(startTime + 185).toISOString(),
      completedAt: new Date(startTime + 410).toISOString(),
      durationMs: 225,
      tokensUsed: 190,
    });

    structuredPayload = {
      blocks: [
        {
          type: "commerce_cart",
          data: {
            cartId: crypto.randomUUID(),
            storeName: "Catálogo da Loja",
            items: [],
            subtotalCents: 0,
            shippingCents: 0,
            discountCents: 0,
            totalCents: 0,
          },
        },
      ],
    };

    responseMessage =
      "Localizei os produtos na loja com estoque confirmado. O carrinho foi montado abaixo com valores atualizados em tempo real:";
    updatedMemory.last_commerce_query = promptLower.slice(0, 40);
    updatedMemory.last_interaction_topic = userPrompt.slice(0, 40);
  } else if (
    promptLower.includes("rastrear") ||
    promptLower.includes("rastreio") ||
    (promptLower.includes("status") && promptLower.includes("pedido"))
  ) {
    steps.push({
      id: `step-2-${startTime}`,
      type: "tool",
      label: "Acompanhamento do Pedido (order_events)",
      detail: "Consultando linha do tempo da entrega e registros de envio",
      status: "completed",
      startedAt: new Date(startTime + 185).toISOString(),
      completedAt: new Date(startTime + 370).toISOString(),
      durationMs: 185,
      tokensUsed: 140,
    });

    responseMessage =
      "Para consultar o rastreio com precisão, informe o número do pedido ou o código de acompanhamento. Assim consigo conferir os dados confirmados de envio para você.";
    updatedMemory.last_tracking_query = new Date().toISOString();
    updatedMemory.last_interaction_topic = userPrompt.slice(0, 40);
  } else if (
    promptLower.includes("agendar") ||
    promptLower.includes("agendamento") ||
    (promptLower.includes("marcar") &&
      (promptLower.includes("horário") || promptLower.includes("consulta")))
  ) {
    steps.push({
      id: `step-2-${startTime}`,
      type: "tool",
      label: "Consulta de Disponibilidade e Horários (booking_services)",
      detail: "Identificando horários livres e disponibilidade do profissional",
      status: "completed",
      startedAt: new Date(startTime + 185).toISOString(),
      completedAt: new Date(startTime + 400).toISOString(),
      durationMs: 215,
      tokensUsed: 165,
    });

    structuredPayload = {
      blocks: [
        {
          type: "commerce_appointment",
          data: {
            appointmentId: crypto.randomUUID(),
            serviceTitle: "Consultoria e Atendimento Especializado",
            storeName: "Espaço Integrado Waesy",
            scheduledAt: new Date(Date.now() + 86400000).toISOString(),
            status: "pending",
            priceCents: 15000,
          },
        },
      ],
    };

    responseMessage =
      "Encontrei horários disponíveis na agenda do especialista. Você pode selecionar o horário e confirmar o agendamento diretamente:";
    updatedMemory.last_booking_query = new Date().toISOString();
    updatedMemory.last_interaction_topic = userPrompt.slice(0, 40);
  } else {
    steps.push({
      id: `step-2-${startTime}`,
      type: "model",
      label: "Organização da Resposta Consultiva",
      detail: "Adequando orientações e diretrizes de atendimento",
      status: "completed",
      startedAt: new Date(startTime + 185).toISOString(),
      completedAt: new Date(startTime + 410).toISOString(),
      durationMs: 225,
      tokensUsed: 195,
    });

    responseMessage = `Recebi sua mensagem e organizei as orientações para o seu atendimento. Como posso te apoiar nos próximos passos?`;
    updatedMemory.last_interaction_topic = userPrompt.slice(0, 40);
  }

  return {
    responseMessage,
    activitySteps: steps,
    artifact,
    structuredPayload,
    updatedMemory,
  };
}
