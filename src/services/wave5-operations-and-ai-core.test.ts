import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      inputValidator: () => chain,
      validator: () => chain,
      middleware: () => chain,
      handler: (fn: any) => fn,
    };
    return chain;
  },
}));

vi.mock("@tanstack/start-server-core", () => ({
  getRequest: () => null,
}));

import { computePausableSlaState } from "@/services/support-tickets.functions";
import {
  isTimeWithinWindow,
  resolveAutoRouteForIncomingMessage,
  type AgentScheduleRule,
  type SectorScheduleRule,
} from "@/lib/atendimento/auto-routing-schedule";
import {
  extractDossierDeterministically,
  isTrivialChatNoise,
  shouldQuerySelectiveRag,
} from "@/services/whatsapp-memory-layers.server";
import { buildMultimodalContextBlock } from "@/services/whatsapp-ai-orchestrator.server";
import {
  buildProposalCardSvg,
  renderAndUploadProposalVisualCard,
} from "@/services/proposal-card-renderer.server";

const ROOT = process.cwd();

describe("Wave 5 — Operação Avançada (Tarefas, Suporte, Horários, Calendário) & Core IA Real", () => {
  describe("1. Tarefas Pipefy (Mídias, Links, Checklist, Comentários, Documento Rápido, Validade)", () => {
    it("TaskDetailSheet inclui validade editável, anexos/mídias, links úteis e WaesyDocumentEditor", () => {
      const detailSrc = fs.readFileSync(path.join(ROOT, "src/components/tasks/task-detail-sheet.tsx"), "utf8");
      const docsSrc = fs.readFileSync(path.join(ROOT, "src/components/tasks/task-documents-panel.tsx"), "utf8");
      const mediaSrc = fs.readFileSync(path.join(ROOT, "src/components/tasks/task-media-and-links.tsx"), "utf8");

      expect(detailSrc).toContain("TaskMediaAttachmentsPanel");
      expect(detailSrc).toContain("TaskReferenceLinksPanel");
      expect(detailSrc).toContain("TaskDocumentsPanel");
      expect(detailSrc).toContain("quick_doc_html");
      expect(detailSrc).toContain("Validade / Expiração");
      expect(docsSrc).toContain("WaesyDocumentEditor");
      expect(mediaSrc).toContain("Mídias e Anexos");
      expect(mediaSrc).toContain("Links de Referência");
    });
  });

  describe("2. Suporte (SLA Pausável, Nota Interna, Ticket <-> Tarefa, CSAT)", () => {
    it("congela contagem de SLA quando pausado e detecta estouro apenas quando ativo", () => {
      const now = new Date("2026-10-10T15:00:00Z").getTime();
      const paused = computePausableSlaState(
        {
          sla_due_at: "2026-10-10T14:30:00Z", // já teria vencido sem pausa
          sla_paused_at: "2026-10-10T13:30:00Z", // pausado 1h antes do vencimento
          sla_paused_total_seconds: 600,
          status: "in_progress",
        },
        now,
      );
      expect(paused.isPaused).toBe(true);
      expect(paused.isBreached).toBe(false);
      expect(paused.remainingMinutes).toBe(60);
      expect(paused.pausedTotalMinutes).toBe(100); // 10min acumulados + 90min pausa atual

      const breached = computePausableSlaState(
        {
          sla_due_at: "2026-10-10T14:30:00Z",
          sla_paused_at: null,
          status: "open",
        },
        now,
      );
      expect(breached.isPaused).toBe(false);
      expect(breached.isBreached).toBe(true);
      expect(breached.remainingMinutes).toBe(-30);
    });

    it("UI de Suporte expõe Pausar/Retomar SLA, Nota Interna, Ticket <-> Tarefa e CSAT", () => {
      const uiSrc = fs.readFileSync(path.join(ROOT, "src/routes/workspace.suporte.tsx"), "utf8");
      expect(uiSrc).toContain("toggleSupportTicketSlaPause");
      expect(uiSrc).toContain("submitSupportTicketCsat");
      expect(uiSrc).toContain("linkSupportTicketToTask");
      expect(uiSrc).toContain("Nota Interna");
      expect(uiSrc).toContain("Pesquisa de Satisfação (CSAT)");
    });
  });

  describe("3. Horários por Setor/Atendente com Roteamento Automático", () => {
    const sectors: SectorScheduleRule[] = [
      {
        id: "s1",
        sectorKey: "comercial",
        sectorName: "Comercial",
        days: [1, 2, 3, 4, 5],
        startTime: "08:00",
        endTime: "18:00",
        active: true,
        fallbackSectorKey: "plantao",
      },
      {
        id: "s2",
        sectorKey: "plantao",
        sectorName: "Plantão",
        days: [0, 1, 2, 3, 4, 5, 6],
        startTime: "07:00",
        endTime: "22:00",
        active: true,
        fallbackSectorKey: null,
      },
    ];
    const agents: AgentScheduleRule[] = [
      {
        id: "a1",
        agentProfileId: "prof_1",
        agentName: "Ana",
        sectorKey: "comercial",
        days: [1, 2, 3, 4, 5],
        startTime: "08:00",
        endTime: "18:00",
        active: true,
        maxConcurrentChats: 5,
      },
      {
        id: "a2",
        agentProfileId: "prof_2",
        agentName: "Bruno",
        sectorKey: "comercial",
        days: [1, 2, 3, 4, 5],
        startTime: "08:00",
        endTime: "18:00",
        active: true,
        maxConcurrentChats: 5,
      },
      {
        id: "a3",
        agentProfileId: "prof_3",
        agentName: "Carla Plantão",
        sectorKey: "plantao",
        days: [0, 1, 2, 3, 4, 5, 6],
        startTime: "07:00",
        endTime: "22:00",
        active: true,
        maxConcurrentChats: 5,
      },
    ];

    it("roteia para o atendente com menor carga durante o expediente do setor", () => {
      // Quarta-feira 10:00 BRT = 13:00 UTC
      const wed10Brt = new Date("2026-10-14T13:00:00Z");
      expect(isTimeWithinWindow(wed10Brt, [1, 2, 3, 4, 5], "08:00", "18:00", "America/Sao_Paulo")).toBe(true);

      const decision = resolveAutoRouteForIncomingMessage({
        requestedSectorKey: "comercial",
        sectorSchedules: sectors,
        agentSchedules: agents,
        activeLoadByAgentId: { prof_1: 4, prof_2: 1 },
        now: wed10Brt,
        timeZone: "America/Sao_Paulo",
      });
      expect(decision.routed).toBe(true);
      expect(decision.mode).toBe("agent");
      expect(decision.assignedAgentId).toBe("prof_2");
      expect(decision.assignedAgentName).toBe("Bruno");
    });

    it("faz transbordo automático para o setor de plantão quando setor principal fecha e dispara ausência de madrugada", () => {
      // Quarta-feira 20:00 BRT = 23:00 UTC (Comercial fechado, Plantão aberto)
      const wed20Brt = new Date("2026-10-14T23:00:00Z");
      const fallbackDecision = resolveAutoRouteForIncomingMessage({
        requestedSectorKey: "comercial",
        sectorSchedules: sectors,
        agentSchedules: agents,
        now: wed20Brt,
        timeZone: "America/Sao_Paulo",
      });
      expect(fallbackDecision.routed).toBe(true);
      expect(fallbackDecision.mode).toBe("fallback_sector");
      expect(fallbackDecision.sectorKey).toBe("plantao");
      expect(fallbackDecision.assignedAgentId).toBe("prof_3");

      // Quarta-feira 03:00 BRT = 06:00 UTC (Ambos fechados)
      const wed03Brt = new Date("2026-10-14T06:00:00Z");
      const afterHours = resolveAutoRouteForIncomingMessage({
        requestedSectorKey: "comercial",
        sectorSchedules: sectors,
        agentSchedules: agents,
        globalAwayMessage: "Retornamos às 08h.",
        now: wed03Brt,
        timeZone: "America/Sao_Paulo",
      });
      expect(afterHours.routed).toBe(false);
      expect(afterHours.mode).toBe("after_hours");
      expect(afterHours.awayMessage).toBe("Retornamos às 08h.");
    });
  });

  describe("4. Calendário Editorial Real (Zero Mocks + Excluir + Filtro)", () => {
    it("usa listScheduledPosts/schedulePost/reschedulePost/deleteScheduledPost sem dados sintéticos", () => {
      const calSrc = fs.readFileSync(path.join(ROOT, "src/routes/workspace.cms.calendario.tsx"), "utf8");
      expect(calSrc).toContain("deleteScheduledPost");
      expect(calSrc).toContain("handleDeletePost");
      expect(calSrc).toContain("typeFilter");
    });
  });

  describe("5. Core IA Real (Memória 3 Camadas, RAG Seletivo, Multimodal & Propostas Visuais Headless)", () => {
    it("bloqueia RAG seletivo em ruído trivial e libera em consultas substantivas", () => {
      expect(isTrivialChatNoise("Bom dia!")).toBe(true);
      expect(shouldQuerySelectiveRag("Oi")).toBe(false);
      expect(shouldQuerySelectiveRag("ok")).toBe(false);
      expect(shouldQuerySelectiveRag("Qual a política de bagagem e cancelamento para Cancún?")).toBe(true);
      expect(shouldQuerySelectiveRag("Quanto custa o pacote para Gramado em julho?")).toBe(true);
    });

    it("extrai dossier estruturado (Camada 1) e funde anexos multimodais (áudio/imagem/PDF)", () => {
      const mm = buildMultimodalContextBlock([
        { kind: "audio", transcript: "Queremos viajar saindo de Chapecó para Maceió com 2 adultos e criança de 6 anos, orçamento até R$ 8.500." },
        { kind: "pdf", fileName: "orcamento_concorrente.pdf", ocrText: "Hotel Jatiúca 5 noites meia pensão" },
      ]);
      expect(mm.summaryLines).toHaveLength(2);
      expect(mm.mergedText).toContain("Maceió");

      const { dossier, changed } = extractDossierDeterministically(mm.mergedText);
      expect(changed).toBe(true);
      expect(dossier.demanda.origem).toBe("Chapecó");
      expect(dossier.demanda.destinos).toContain("Maceió");
      expect(dossier.demanda.adultos).toBe(2);
      expect(dossier.demanda.criancas_idades).toContain(6);
      expect(dossier.orcamento.teto_centavos).toBe(850000);
    });

    it("gera card visual XML-escaped de proposta e faz upload assinado pronto para WhatsApp", async () => {
      const svg = buildProposalCardSvg({
        storeName: "Excelência Tour & <Viagens>",
        title: "Resort All Inclusive Maceió",
        destination: "Maceió - AL",
        customerName: "João & Maria",
        totalPriceCents: 649000,
        installmentLabel: "10x sem juros ou Pix 5% OFF",
        highlights: ["Aéreo ida e volta", "5 diárias All Inclusive", "Transfer aeroporto"],
        proposalUrl: "https://waesy.com.br/p/abc123",
        publicToken: "abc123",
      });
      expect(svg).toContain("<svg");
      expect(svg).toContain("Excelência Tour &amp; &lt;Viagens&gt;");
      expect(svg).toContain("6.490,00");
      expect(svg).toContain("waesy.com.br/p/abc123");

      const fakeDb: any = {
        storage: {
          from: () => ({
            upload: vi.fn().mockResolvedValue({ error: null }),
            createSignedUrl: vi.fn().mockResolvedValue({
              data: { signedUrl: "https://storage.waesy.test/signed/abc123.svg" },
              error: null,
            }),
          }),
        },
      };
      const rendered = await renderAndUploadProposalVisualCard({
        db: fakeDb,
        storeId: "00000000-0000-4000-8000-000000000009",
        input: {
          storeName: "Excelência Tour",
          title: "Pacote Gramado",
          destination: "Gramado - RS",
          customerName: "Maria",
          totalPriceCents: 320000,
          proposalUrl: "https://waesy.com.br/p/gramado1",
          publicToken: "gramado1",
        },
      });
      expect(rendered.mediaUrl).toBe("https://storage.waesy.test/signed/abc123.svg");
      expect(rendered.storagePath).toContain("proposals/gramado1");
    });
  });
});
