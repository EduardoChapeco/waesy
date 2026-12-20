import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  getMasterSidebarPillars,
  resolveWorkspaceNavigation,
} from "@/lib/workspace-navigation";
import { checkStoreVerticalAccess } from "@/lib/architecture/vertical-entitlement";
import {
  evaluateIdleOverflowTransfer,
  isCompanyOpenAt,
  resolveAutoRouteForIncomingMessage,
  type AgentScheduleRule,
  type CompanyScheduleConfig,
  type SectorScheduleRule,
} from "@/lib/atendimento/auto-routing-schedule";
import { getWhatsAppNicheCatalog } from "@/lib/niches/niche-ssot";
import { sanitizeRichDocumentHtml } from "@/lib/sanitize";
import { normalizeInitialDocumentContent } from "@/components/studio/WaesyDocumentEditor";
import {
  OMNI_APP_BLUEPRINTS,
  buildCanonicalOmniAppPageSnapshot,
} from "@/services/omni-apps-blueprint.functions";
import { OmniPageDocumentSchema } from "@/types/omni-builder";
import { assertSafeOperatorBaseUrl } from "@/lib/security/operator-url-guard";
import {
  calculateNormalizedPricing,
  resolveSupplierChannelMarkup,
} from "@/lib/travel-pricing";

const ROOT = process.cwd();
const readSource = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), "utf8");

describe("Master Revisional E2E Closure (Fases A–G)", () => {
  describe("Fase A — Navegação, Copilot Entitlement, Zero as never e Calendário Editorial", () => {
    it("configura pilares de Turismo sem Radar, inclui Calendário Editorial e Fretes/Cotações e usa whatsapp-automations", () => {
      const groups = resolveWorkspaceNavigation(
        { segment: "tourism", settings: { segment: "tourism", onboarding_completed: true } },
        { userRole: "owner" },
      );
      const pillars = getMasterSidebarPillars(groups, {
        segment: "tourism",
        settings: { segment: "tourism", onboarding_completed: true },
      });

      const iaPillar = pillars.find((p) => p.id === "inteligencia");
      expect(iaPillar?.label).toBe("Assistente IA");
      expect(iaPillar?.label).not.toBe("Radar");
      expect(iaPillar?.items.some((i) => i.path === "/workspace/copilot" && i.label === "Copilot")).toBe(true);

      const atendimentoPillar = pillars.find((p) => p.id === "atendimento");
      expect(atendimentoPillar?.items.some((i) => i.path === "/workspace/whatsapp/automacoes")).toBe(true);

      const allPaths = pillars.flatMap((p) => p.items.map((i) => i.path));
      expect(allPaths).toContain("/workspace/cms/calendario");
      expect(allPaths).not.toContain("/workspace/configuracoes/fretes/cotacoes");

      const retailPaths = getMasterSidebarPillars(
        resolveWorkspaceNavigation({ segment: "retail", settings: { segment: "retail", onboarding_completed: true } }),
        { segment: "retail", settings: { segment: "retail", onboarding_completed: true } },
      ).flatMap((p) => p.items.map((i) => i.path));
      expect(retailPaths).toContain("/workspace/configuracoes/fretes/cotacoes");

      const flyoutSrc = readSource("src/components/workspace/workspace-sidebar-flyout.tsx");
      expect(flyoutSrc).toContain("externalNewTab");
      expect(flyoutSrc).toContain('target="_blank"');
    });

    it("libera Copilot para planos Pro/Enterprise/Admin Master mesmo em marca vertical dedicada e bloqueia Free sem add-on", () => {
      const proDecision = checkStoreVerticalAccess(
        { subscription_tier: "pro", brand_origin: "turis" },
        { pathname: "/workspace/copilot", isPlatformAdmin: false },
      );
      expect(proDecision.allowed).toBe(true);

      const proIntelDecision = checkStoreVerticalAccess(
        { subscription_tier: "pro", brand_origin: "turis" },
        { pathname: "/workspace/inteligencia/radar", isPlatformAdmin: false },
      );
      expect(proIntelDecision.allowed).toBe(true);

      const adminDecision = checkStoreVerticalAccess(
        { subscription_tier: "free", brand_origin: "turis" },
        { pathname: "/workspace/copilot", isPlatformAdmin: true },
      );
      expect(adminDecision.allowed).toBe(true);

      // Prova negativa: plano free sem add-on de copilot permanece bloqueado em marca vertical
      const freeDecision = checkStoreVerticalAccess(
        { subscription_tier: "free", brand_origin: "turis" },
        { pathname: "/workspace/copilot", isPlatformAdmin: false },
      );
      expect(freeDecision.allowed).toBe(false);
    });

    it("elimina todos os casts as never em Links de Catálogo e Pedidos", () => {
      for (const file of [
        "src/routes/workspace.catalogo.produtos.$id.tsx",
        "src/routes/workspace.catalogo.produtos.index.tsx",
        "src/routes/workspace.pedidos.index.tsx",
      ]) {
        const src = readSource(file);
        expect(src, `${file} não deve conter as never`).not.toContain("as never");
      }
    });
  });

  describe("Fase B — Tarefas Toolbar, Higiene Atendimento, Chat Nova Aba e Motor 3 Níveis de Horários", () => {
    it("respeita múltiplos turnos e exceções de feriados em isCompanyOpenAt", () => {
      const company: CompanyScheduleConfig = {
        timeZone: "America/Sao_Paulo",
        weekdays: {
          1: {
            active: true,
            shifts: [
              { startTime: "08:00", endTime: "12:00" },
              { startTime: "13:30", endTime: "18:00" },
            ],
          },
        },
        holidays: [
          { date: "2026-12-25", label: "Natal", closed: true },
          {
            date: "2026-12-24",
            label: "Véspera",
            closed: false,
            shifts: [{ startTime: "08:00", endTime: "12:00" }],
          },
        ],
      };

      // Segunda-feira 10:00 BRT (dentro do 1o turno) -> aberto
      expect(isCompanyOpenAt(new Date("2026-11-23T13:00:00.000Z"), company)).toBe(true);
      // Segunda-feira 12:30 BRT (intervalo entre turnos) -> fechado
      expect(isCompanyOpenAt(new Date("2026-11-23T15:30:00.000Z"), company)).toBe(false);
      // Feriado fechado (Natal) -> fechado
      expect(isCompanyOpenAt(new Date("2026-12-25T13:00:00.000Z"), company)).toBe(false);
      // Feriado com expediente reduzido (10:00 BRT -> aberto; 14:00 BRT -> fechado)
      expect(isCompanyOpenAt(new Date("2026-12-24T13:00:00.000Z"), company)).toBe(true);
      expect(isCompanyOpenAt(new Date("2026-12-24T17:00:00.000Z"), company)).toBe(false);
    });

    it("roteia por menor carga (least_load) ignorando agentes offline/ausentes/lotados e faz transbordo por ociosidade", () => {
      const company: CompanyScheduleConfig = {
        timeZone: "America/Sao_Paulo",
        weekdays: {
          1: { active: true, shifts: [{ startTime: "08:00", endTime: "18:00" }] },
        },
      };
      const sectorSchedules: SectorScheduleRule[] = [
        {
          sectorKey: "vendas",
          sectorName: "Vendas",
          active: true,
          days: [1],
          startTime: "08:00",
          endTime: "18:00",
          inheritCompanySchedule: true,
          routingMode: "least_load",
          idleOverflowMinutes: 15,
          aiOffHoursEnabled: true,
        },
      ];
      const agentSchedules: AgentScheduleRule[] = [
        {
          agentProfileId: "agent-offline",
          agentName: "Ana",
          sectorKey: "vendas",
          active: true,
          days: [1],
          startTime: "08:00",
          endTime: "18:00",
          attendancePresence: "offline",
          maxConcurrentChats: 5,
        },
        {
          agentProfileId: "agent-full",
          agentName: "Bruno",
          sectorKey: "vendas",
          active: true,
          days: [1],
          startTime: "08:00",
          endTime: "18:00",
          attendancePresence: "online",
          maxConcurrentChats: 2,
        },
        {
          agentProfileId: "agent-free",
          agentName: "Carla",
          sectorKey: "vendas",
          active: true,
          days: [1],
          startTime: "08:00",
          endTime: "18:00",
          attendancePresence: "online",
          maxConcurrentChats: 5,
        },
      ];
      const activeLoadByAgentId = { "agent-offline": 0, "agent-full": 2, "agent-free": 1 };

      // Segunda-feira 10:00 BRT -> seleciona Carla (única online com capacidade)
      const openDecision = resolveAutoRouteForIncomingMessage({
        companySchedule: company,
        sectorSchedules,
        agentSchedules,
        activeLoadByAgentId,
        requestedSectorKey: "vendas",
        now: new Date("2026-11-23T13:00:00.000Z"),
      });
      expect(openDecision.assignedAgentId).toBe("agent-free");
      expect(openDecision.activateAiOffHours).toBe(false);

      // Fora do expediente (22:00 BRT) -> aciona IA off-hours
      const closedDecision = resolveAutoRouteForIncomingMessage({
        companySchedule: company,
        sectorSchedules,
        agentSchedules,
        activeLoadByAgentId,
        requestedSectorKey: "vendas",
        now: new Date("2026-11-24T01:00:00.000Z"),
      });
      expect(closedDecision.assignedAgentId).toBeNull();
      expect(closedDecision.activateAiOffHours).toBe(true);

      // Transbordo por ociosidade: positivo após 20min, negativo com 5min
      const overflowYes = evaluateIdleOverflowTransfer({
        sectorKey: "vendas",
        currentAgentId: "agent-full",
        idleMinutesSinceCustomerMessage: 20,
        idleOverflowMinutes: 15,
        agentSchedules,
        activeLoadByAgentId,
        now: new Date("2026-11-23T13:00:00.000Z"),
      });
      expect(overflowYes.shouldTransfer).toBe(true);
      expect(overflowYes.nextAgentId).toBe("agent-free");

      const overflowNo = evaluateIdleOverflowTransfer({
        sectorKey: "vendas",
        currentAgentId: "agent-full",
        idleMinutesSinceCustomerMessage: 5,
        idleOverflowMinutes: 15,
        agentSchedules,
        activeLoadByAgentId,
        now: new Date("2026-11-23T13:00:00.000Z"),
      });
      expect(overflowNo.shouldTransfer).toBe(false);
    });

    it("remove Chat Ao Vivo e strings técnicas unknown/RPC tenant-scoped do módulo de Atendimento", () => {
      const headerSrc = readSource("src/components/atendimento/AtendimentoSubmoduleHeader.tsx");
      expect(headerSrc).not.toContain("Chat Ao Vivo");
      expect(headerSrc).toContain('target="_blank"');

      const metricsSrc = readSource("src/components/chat/whatsapp-operations-metrics-panel.tsx");
      const metricsFnSrc = readSource("src/services/whatsapp-operations-metrics.functions.ts");
      expect(metricsSrc).not.toContain("RPC tenant-scoped");
      expect(metricsSrc).not.toContain("desconhecido");
      expect(metricsSrc).toContain("formatOperationalWorkerStatusLabel");
      expect(metricsFnSrc).toContain("Aguardando Primeiro Canal");
    });
  });

  describe("Fase C — WhatsApp Automações: Destravamento de Scroll e Isolamento de Nichos", () => {
    it("entrega 6 blocos e 6 templates exclusivos de Turismo com marca da agência (zero Waesy/mobilidade/varejo)", () => {
      const tourism = getWhatsAppNicheCatalog("tourism", "Excelência Tour");
      expect(tourism.blocks.length).toBeGreaterThanOrEqual(6);
      expect(tourism.templates.length).toBeGreaterThanOrEqual(6);

      const serialized = JSON.stringify(tourism).toLowerCase();
      expect(serialized).toContain("excelência tour");
      expect(serialized).not.toContain("waesy");
      expect(serialized).not.toContain("motolink");
      expect(serialized).not.toContain("entrega de comida");

      // Prova negativa: gastronomia não vaza blocos de turismo/passagens aéreas
      const gastro = getWhatsAppNicheCatalog("gastronomy", "Sabor Local");
      expect(gastro.blocks.length).toBeGreaterThanOrEqual(3);
      const gastroSerialized = JSON.stringify(gastro).toLowerCase();
      expect(gastroSerialized).not.toContain("embarque");
      expect(gastroSerialized).not.toContain("passaporte");
    });

    it("libera scroll em /workspace/whatsapp/automacoes no workspace-shell", () => {
      const shellSrc = readSource("src/components/workspace/workspace-shell.tsx");
      expect(shellSrc).toContain("/workspace/whatsapp/automacoes");
    });
  });

  describe("Fase D — App Oficial Studio Click-to-Edit e Cotador Multi-Quarto", () => {
    it("garante contrato postMessage Click-to-Edit, aba Aéreo + Hotel e modo Grupo >= 10", () => {
      const stageSrc = readSource("src/components/branded-app/branded-app-device-stage.tsx");
      const previewSrc = readSource("src/routes/app.preview.$slug.tsx");
      const rendererSrc = [
        readSource("src/components/branded-app/app-sections-renderer.tsx"),
        readSource("src/components/branded-app/renderers/BlocksLayoutWrapper.tsx"),
      ].join("\n");
      const editorSrc = readSource("src/components/branded-app/branded-app-workspace-editor.tsx");
      expect(stageSrc).toContain("WAESY_APP_PREVIEW_SELECT_SECTION");
      expect(previewSrc).toContain("WAESY_APP_PREVIEW_SELECT_SECTION");
      expect(rendererSrc).toContain("data-section-id");
      expect(editorSrc).toContain("onSelectSection");
      expect(editorSrc).toContain('target="_blank"');

      const searchPanelSrc = readSource("src/components/tourism/tourism-dynamic-search-panel.tsx");
      expect(searchPanelSrc).toContain("Aéreo + Hotel");

      const pickerSrc = readSource("src/components/tourism/tourism-multi-room-picker.tsx");
      expect(pickerSrc).toContain("Grupo / Excursão");

      const quoteHeroSrc = readSource("src/components/commerce/dynamic-sections/tourism-quote-hero.tsx");
      expect(quoteHeroSrc).toContain("TourismMultiRoomPicker");
    });
  });

  describe("Fase E — Editor TipTap Word/Google Docs, Sanitização XSS e Studio Full-Page", () => {
    it("converte tabelas GFM, listas, checklists e citações Markdown para HTML TipTap sem corromper HTML existente", () => {
      const md = [
        "# Contrato de Viagem",
        "",
        "| Item | Valor |",
        "| :--- | ---: |",
        "| Aéreo GRU-MCO | R$ 4.500,00 |",
        "",
        "- [x] Passaporte válido",
        "- [ ] Seguro viagem",
        "",
        "> Cláusula de transparência",
      ].join("\n");

      const html = normalizeInitialDocumentContent(md);
      expect(html).toContain("<h1>Contrato de Viagem</h1>");
      expect(html).toContain("<table><thead><tr><th>Item</th><th>Valor</th></tr></thead>");
      expect(html).toContain("<td>Aéreo GRU-MCO</td>");
      expect(html).toContain('data-type="taskList"');
      expect(html).toContain('data-checked="true"');
      expect(html).toContain("<blockquote>");

      // Idempotência para HTML já formatado
      const existingHtml = '<p style="text-align:center"><strong>Já em HTML</strong></p>';
      expect(normalizeInitialDocumentContent(existingHtml)).toBe(existingHtml);
    });

    it("preserva estilos inline seguros e bloqueia payloads XSS perigosos em sanitizeRichDocumentHtml", () => {
      const safeInput =
        '<p style="text-align:justify;line-height:1.5"><span style="color:#1e293b;background-color:#fef3c7;font-size:16px">Cláusula</span></p><hr data-page-break="true" class="waesy-page-break" />';
      const cleaned = sanitizeRichDocumentHtml(safeInput);
      expect(cleaned).toContain("text-align:justify");
      expect(cleaned).toContain("line-height:1.5");
      expect(cleaned).toContain("color:#1e293b");
      expect(cleaned).toContain('data-page-break="true"');

      // Prova negativa anti-XSS
      const malicious =
        '<p onclick="alert(1)" style="background-image:url(javascript:alert(1));color:expression(alert(2))">Texto</p><script>alert(3)</script><iframe src="https://evil.test"></iframe><a href="javascript:alert(4)">Link</a>';
      const neutralized = sanitizeRichDocumentHtml(malicious);
      expect(neutralized).not.toContain("<script");
      expect(neutralized).not.toContain("<iframe");
      expect(neutralized).not.toContain("onclick");
      expect(neutralized).not.toContain("javascript:");
      expect(neutralized).not.toContain("expression(");
      expect(neutralized).not.toContain("url(");
    });

    it("remove código morto e textareas duplicados em Contratos, UniversalDocumentStudio e entrega rota de Orçamentos Editor", () => {
      const contractEditorRoute = readSource("src/routes/workspace.contratos.$id.editor.tsx");
      expect(contractEditorRoute).not.toContain("function ContractEditorPage");

      const positionerSrc = readSource("src/components/contracts/signature-positioner-canvas.tsx");
      expect(positionerSrc).toContain("<WaesyDocumentEditor");
      expect(positionerSrc).not.toContain("<textarea");

      const udsSrc = readSource("src/components/documents/UniversalDocumentStudio.tsx");
      expect(udsSrc).toContain("<WaesyDocumentEditor");

      const quoteEditorRoute = readSource("src/routes/workspace.orcamentos.$id.editor.tsx");
      expect(quoteEditorRoute).toContain("WaesyStudioShell");
      expect(quoteEditorRoute).toContain("WaesyDocumentEditor");
    });
  });

  describe("Fase F — Builder Unificado Sem JSON Cru, OmniAppMarket Snapshot Não-Vazio e OmniEditor", () => {
    it("gera snapshot 100% válido no OmniPageDocumentSchema com blocos não-vazios para TODOS os Omni Apps", () => {
      for (const [appId, blueprint] of Object.entries(OMNI_APP_BLUEPRINTS)) {
        for (const page of blueprint.pages) {
          const snapshot = buildCanonicalOmniAppPageSnapshot(
            appId as keyof typeof OMNI_APP_BLUEPRINTS,
            blueprint,
            page,
            "00000000-0000-4000-8000-000000000001",
          );
          const parsed = OmniPageDocumentSchema.safeParse(snapshot);
          expect(parsed.success, `${appId}/${page.slug} deve passar no OmniPageDocumentSchema`).toBe(true);
          expect(snapshot.blocks.length).toBeGreaterThan(0);
          for (const blk of snapshot.blocks) {
            expect(blk.config).toBeTypeOf("object");
          }
        }
      }
    });

    it("erradica JSON textarea do Builder Unificado e limpa jargão dev do OmniAppMarketModal", () => {
      const builderIdxSrc = readSource("src/routes/workspace.builder.index.tsx");
      expect(builderIdxSrc).not.toContain("Estrutura Editável (JSON)");
      expect(builderIdxSrc).not.toContain("<textarea");
      expect(builderIdxSrc).toContain("<WaesyDocumentEditor");

      const marketSrc = readSource("src/components/admin/builder/OmniAppMarketModal.tsx");
      expect(marketSrc).toContain("Já Instalado");
      expect(marketSrc).not.toContain("BFF Nativo Ativo");
      expect(marketSrc).not.toContain("v{selectedApp.version}");
    });
  });

  describe("Fase G — InfoTravel URL Guard, Markup Comercial por Canal (Net vs Gross) e Higiene de Botões", () => {
    it("normaliza /api/v1 no Base URL do InfoTravel e bloqueia SSRF para hosts privados", () => {
      expect(assertSafeOperatorBaseUrl("https://api.orinter.com.br/api/v1/")).toBe("https://api.orinter.com.br");
      expect(assertSafeOperatorBaseUrl("https://api.orinter.com.br/api/v1")).toBe("https://api.orinter.com.br");
      expect(assertSafeOperatorBaseUrl("https://api.orinter.com.br/")).toBe("https://api.orinter.com.br");

      // Prova negativa anti-SSRF
      expect(() => assertSafeOperatorBaseUrl("http://127.0.0.1:8080")).toThrow(/SSRF_GUARD/);
      expect(() => assertSafeOperatorBaseUrl("https://169.254.169.254/latest/meta-data")).toThrow(/SSRF_GUARD/);
    });

    it("aplica markup comercial por canal (App 12% vs Agência 14% vs Corporativo 8%) em modo Net e 0% extra em modo Gross", () => {
      const netSupplier = {
        app_markup_percent: 12,
        agency_markup_percent: 14,
        corporate_markup_percent: 8,
        fare_pricing_mode: "net" as const,
      };

      const appRes = resolveSupplierChannelMarkup({ channel: "app", supplier: netSupplier });
      const agencyRes = resolveSupplierChannelMarkup({ channel: "agency", supplier: netSupplier });
      const corpRes = resolveSupplierChannelMarkup({ channel: "corporate", supplier: netSupplier });

      expect(appRes.effectiveMarkupPercent).toBe(12);
      expect(agencyRes.effectiveMarkupPercent).toBe(14);
      expect(corpRes.effectiveMarkupPercent).toBe(8);

      const appPricing = calculateNormalizedPricing({
        netAmountCents: 100000,
        agencyMarkupPercent: appRes.effectiveMarkupPercent,
        farePricingMode: appRes.farePricingMode,
      });
      const agencyPricing = calculateNormalizedPricing({
        netAmountCents: 100000,
        agencyMarkupPercent: agencyRes.effectiveMarkupPercent,
        farePricingMode: agencyRes.farePricingMode,
      });
      expect(appPricing.selling_total_cents).toBe(112000);
      expect(agencyPricing.selling_total_cents).toBe(114000);

      // Prova negativa / regime Gross: tarifa comissionada não soma markup duplicado
      const grossRes = resolveSupplierChannelMarkup({
        channel: "app",
        supplier: { ...netSupplier, fare_pricing_mode: "gross" },
      });
      expect(grossRes.effectiveMarkupPercent).toBe(0);
      const grossPricing = calculateNormalizedPricing({
        netAmountCents: 100000,
        agencyMarkupPercent: 12,
        farePricingMode: grossRes.farePricingMode,
      });
      expect(grossPricing.agency_markup_cents).toBe(0);
      expect(grossPricing.selling_total_cents).toBe(100000);
    });

    it("remove Markups/Basic Auth/cards vazios das credenciais GDS, remove DEFAULT_OPERATORS e conecta renderProposalCardPngServer", () => {
      const gdsPanelSrc = readSource("src/components/settings/travel-gds-connectors-panel.tsx");
      expect(gdsPanelSrc).not.toContain("Markup Padrão");
      expect(gdsPanelSrc).not.toContain("Basic Auth");
      expect(gdsPanelSrc).not.toContain("TRAVEL_GDS_PROVIDER_CATALOG");

      const infoPanelSrc = readSource("src/components/admin/infotravel-integration-panel.tsx");
      expect(infoPanelSrc).not.toContain("DEFAULT_OPERATORS");

      const toolsSrc = readSource("src/services/whatsapp-ai-agent-tools.server.ts");
      expect(toolsSrc).toContain("renderProposalCardPngServer");

      const viagensSrc = readSource("src/routes/workspace.turismo.viagens.index.tsx");
      expect(viagensSrc).not.toContain("<ModuleTourTrigger");
      expect(viagensSrc).not.toContain("metricsBadge=");
    });
  });
});
