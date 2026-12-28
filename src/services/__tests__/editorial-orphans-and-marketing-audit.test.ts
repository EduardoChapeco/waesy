import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  _computeEditorialUtmMetricsForStore,
  _createEditorialPipeTaskForStore,
  _createScheduledPostForStore,
  _deleteScheduledPostForStore,
  _listScheduledPostsForStore,
  _reschedulePostForStore,
  _syncEditorialPostToWhatsAppCampaignForStore,
  _updateEditorialStageForStore,
  _updateScheduledPostForStore,
  decodeEditorialDescription,
  encodeEditorialDescription,
} from "../editorial.functions";
import {
  buildEditorialUtmUrl,
  composeDeterministicBrandDnaCopy,
  getSeasonalOpportunitiesForMonth,
  getUpcomingSeasonalOpportunities,
  sanitizeTextAgainstDontWords,
} from "@/lib/editorial/editorial-domain";
import { _listStoreBannersForTenant } from "../banner.functions";
import {
  ADMIN_MASTER_ISOLATED_ROUTES,
  WORKSPACE_REDIRECT_COMPAT_ROUTES,
  getMasterSidebarPillars,
  resolveWorkspaceNavigation,
} from "@/lib/workspace-navigation";

function createEmptySupabaseStub(tableRows: Record<string, any[]> = {}) {
  const calls: Array<{ table: string; eqFilters: Array<[string, any]> }> = [];
  return {
    calls,
    from(table: string) {
      const eqFilters: Array<[string, any]> = [];
      const chain: any = {
        select() {
          return chain;
        },
        eq(col: string, val: any) {
          eqFilters.push([col, val]);
          return chain;
        },
        order() {
          return chain;
        },
        then(resolve: any) {
          calls.push({ table, eqFilters });
          const rows = (tableRows[table] || []).filter((r) =>
            eqFilters.every(([col, val]) => r[col] === val),
          );
          return Promise.resolve(resolve({ data: rows, error: null }));
        },
      };
      return chain;
    },
  };
}

describe("DEC-578 — Orphan Routes Coverage, Editorial Zero-Fake & Marketing Multi-Tenant Audit", () => {
  it("listScheduledPosts retorna [] para loja nova sem itens fake hardcoded e filtra estritamente por store_id", async () => {
    const emptyDb = createEmptySupabaseStub({ stories: [], events: [] });
    const newStoreId = "11111111-1111-4111-8111-111111111111";

    const result = await _listScheduledPostsForStore(emptyDb, newStoreId);
    expect(result).toEqual([]);
    expect(emptyDb.calls.every((c) => c.eqFilters.some(([k, v]) => k === "store_id" && v === newStoreId))).toBe(true);

    // Prova positiva + isolamento multi-tenant + preservação de canal/mídia
    const populatedDb = createEmptySupabaseStub({
      stories: [],
      events: [
        {
          id: "ev-1",
          store_id: newStoreId,
          title: "Pacote Bariloche Julho",
          description: encodeEditorialDescription(
            "product_drop",
            "Vagas limitadas com aéreo direto",
            "https://cdn.example.org/bariloche.jpg",
            "whatsapp",
          ),
          event_date: "2026-12-01T15:00:00.000Z",
          created_at: "2026-11-27T10:00:00.000Z",
        },
        {
          id: "ev-other-tenant",
          store_id: "22222222-2222-4222-8222-222222222222",
          title: "Item de Outra Empresa",
          description: "Não deve vazar",
          event_date: "2026-12-01T12:00:00.000Z",
          created_at: "2026-11-27T10:00:00.000Z",
        },
      ],
    });

    const tenantPosts = await _listScheduledPostsForStore(populatedDb, newStoreId);
    expect(tenantPosts).toHaveLength(1);
    expect(tenantPosts[0].title).toBe("Pacote Bariloche Julho");
    expect(tenantPosts[0].type).toBe("product_drop");
    expect(tenantPosts[0].channel).toBe("whatsapp");
    expect(tenantPosts[0].image_url).toBe("https://cdn.example.org/bariloche.jpg");
    expect(tenantPosts[0].content).toBe("Vagas limitadas com aéreo direto");

    const decoded = decodeEditorialDescription(
      encodeEditorialDescription("ad_campaign", "Copy", undefined, "social"),
    );
    expect(decoded).toEqual({
      type: "ad_campaign",
      content: "Copy",
      imageUrl: undefined,
      channel: "social",
    });
  });

  it("garante isolamento multi-tenant por store_id em listStoreBanners (retornando ativos e pausados apenas da empresa ativa)", async () => {
    const storeA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const storeB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const db = createEmptySupabaseStub({
      banners: [
        { id: "b1", store_id: storeA, title: "Banner Ativo A", is_active: true, sort_order: 0 },
        { id: "b2", store_id: storeA, title: "Banner Pausado A", is_active: false, sort_order: 1 },
        { id: "b3", store_id: storeB, title: "Banner Outro Tenant B", is_active: true, sort_order: 0 },
      ],
    });

    const bannersA = await _listStoreBannersForTenant(db, storeA);
    expect(bannersA.map((b) => b.id)).toEqual(["b1", "b2"]);
    expect(bannersA.some((b) => b.store_id === storeB)).toBe(false);
  });

  it("valida que 100% das rotas ativas em src/routes/workspace.*.tsx estão mapeadas na navegação (zero órfãs)", () => {
    const routesDir = path.resolve(process.cwd(), "src/routes");
    const routeFiles = fs
      .readdirSync(routesDir)
      .filter((f) => f.startsWith("workspace.") && f.endsWith(".tsx"));

    const masterPillars = getMasterSidebarPillars(
      resolveWorkspaceNavigation({}, { isMasterMode: true }),
      { isMasterMode: true },
    );
    const allNavPaths = new Set(masterPillars.flatMap((p) => p.items.map((i) => i.path)));
    const excludedFormalPaths = new Set<string>([
      ...ADMIN_MASTER_ISOLATED_ROUTES.map((r) => r.path),
      ...WORKSPACE_REDIRECT_COMPAT_ROUTES.map((r) => r.path),
    ]);

    const orphans: string[] = [];
    for (const file of routeFiles) {
      const routePath =
        "/" +
        file
          .replace(/\.tsx$/, "")
          .replace(/\.index$/, "")
          .replace(/\./g, "/");

      if (routePath === "/workspace") continue;
      if (excludedFormalPaths.has(routePath)) continue;
      if (allNavPaths.has(routePath)) continue;

      // Subrotas de criação (/novo) ou detalhe ($id) devem ter prefixo pai mapeado na navegação
      const isChildOfMappedParent =
        (routePath.endsWith("/novo") || routePath.includes("$")) &&
        Array.from(allNavPaths).some(
          (navPath) => navPath !== "/workspace" && routePath.startsWith(navPath + "/"),
        );
      if (!isChildOfMappedParent) {
        orphans.push(`${file} (${routePath})`);
      }
    }

    expect(orphans).toEqual([]);
  });

  it("erradica strings fake/hardcoded nos serviços e rotas de CMS e Marketing e verifica Calendário Editorial completo", () => {
    const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

    const editorialService = read("src/services/editorial.functions.ts");
    expect(editorialService).not.toContain("Sunset Sessions");
    expect(editorialService).not.toContain("Drop Limitado");

    const calendarioRoute = read("src/routes/workspace.cms.calendario.tsx");
    expect(calendarioRoute).toContain("resolveUnifiedNicheId");
    expect(calendarioRoute).toContain("WorkspaceCanonicalToolbar");
    expect(calendarioRoute).toContain('viewMode === "month"');
    expect(calendarioRoute).toContain('viewMode === "week"');
    expect(calendarioRoute).toContain('viewMode === "kanban"');
    expect(calendarioRoute).toContain('viewMode === "list"');
    expect(calendarioRoute).toMatch(/to[=:]\s*"\/workspace\/estudio"/);
    expect(calendarioRoute).toMatch(/to[=:]\s*"\/workspace\/marketing\/publicacoes"/);
    expect(calendarioRoute).toMatch(/to[=:]\s*"\/workspace\/whatsapp\/automacoes"/);
    expect(calendarioRoute).toContain("Nenhuma publicação agendada");

    const bannersRoute = read("src/routes/workspace.marketing.banners.tsx");
    expect(bannersRoute).toContain("listStoreBanners");
    expect(bannersRoute).not.toContain("listActiveBanners");
    expect(bannersRoute).toContain("ErrorState");

    const socialRoute = read("src/routes/workspace.marketing.social.tsx");
    expect(socialRoute).not.toContain("Item de demonstração");
    expect(socialRoute).not.toContain("Preço de exemplo");
    expect(socialRoute).not.toContain("usewaesy.com");
    expect(socialRoute).toContain("ErrorState");

    const storiesRoute = read("src/routes/workspace.marketing.stories.tsx");
    expect(storiesRoute).not.toContain("Minha Loja");
    expect(storiesRoute).not.toContain("Waesy Loja");
    expect(storiesRoute).not.toContain("Oferta Especial Exclusiva");
    expect(storiesRoute).not.toContain("usewaesy.com");
    expect(storiesRoute).toContain("ErrorState");
  });

  it("executa CRUD completo, reagendamento, fluxo de aprovação/ajuste, UTM, canais múltiplos e isolamento por store_id", async () => {
    const storeA = "11111111-1111-4111-8111-111111111111";
    const storeB = "22222222-2222-4222-8222-222222222222";
    const rowsByTable: Record<string, any[]> = {
      editorial_calendar_posts: [],
      events: [],
      stories: [],
    };
    let seq = 1;

    const createStatefulDb = () => ({
      from(table: string) {
        let op: "select" | "insert" | "update" | "delete" = "select";
        let payload: any = null;
        const eqFilters: Array<[string, any]> = [];
        let expectSingle = false;
        let expectMaybeSingle = false;

        const execute = () => {
          const tableArr = rowsByTable[table] || [];
          if (op === "insert") {
            const newRow = {
              id: `post-${seq++}`,
              created_at: "2026-11-28T10:00:00.000Z",
              updated_at: "2026-11-28T10:00:00.000Z",
              ...payload,
            };
            tableArr.push(newRow);
            rowsByTable[table] = tableArr;
            return { data: expectSingle || expectMaybeSingle ? newRow : [newRow], error: null };
          }
          const matches = (r: any) => eqFilters.every(([col, val]) => r[col] === val);
          if (op === "update") {
            const updated: any[] = [];
            for (let i = 0; i < tableArr.length; i += 1) {
              if (matches(tableArr[i])) {
                tableArr[i] = { ...tableArr[i], ...payload };
                updated.push(tableArr[i]);
              }
            }
            return {
              data: expectSingle || expectMaybeSingle ? updated[0] || null : updated,
              error: null,
            };
          }
          if (op === "delete") {
            rowsByTable[table] = tableArr.filter((r) => !matches(r));
            return { data: null, error: null };
          }
          const found = tableArr.filter(matches);
          return {
            data: expectSingle || expectMaybeSingle ? found[0] || null : found,
            error: null,
          };
        };

        const chain: any = {
          select() {
            return chain;
          },
          insert(p: any) {
            op = "insert";
            payload = p;
            return chain;
          },
          update(p: any) {
            op = "update";
            payload = p;
            return chain;
          },
          delete() {
            op = "delete";
            return chain;
          },
          eq(col: string, val: any) {
            eqFilters.push([col, val]);
            return chain;
          },
          order() {
            return chain;
          },
          single() {
            expectSingle = true;
            return Promise.resolve(execute());
          },
          maybeSingle() {
            expectMaybeSingle = true;
            return Promise.resolve(execute());
          },
          then(resolve: any) {
            return Promise.resolve(resolve(execute()));
          },
        };
        return chain;
      },
    });

    const db = createStatefulDb();

    // 1. Loja nova vazia -> []
    expect(await _listScheduledPostsForStore(db, storeA)).toEqual([]);

    // 2. Criar publicação multicanal com campanha/UTM e status Aguardando Aprovação
    const created = await _createScheduledPostForStore(db, storeA, "user-1", {
      title: "Férias de Julho em Bariloche",
      content: "Pacote completo saindo de Chapecó com aéreo e hotel.",
      firstComment: "Consulte vagas no link da bio",
      hashtags: ["Bariloche", "FeriasDeJulho"],
      type: "product_drop",
      channels: ["instagram_feed", "whatsapp_campaign", "app_vitrine"],
      mediaItems: [
        { id: "m1", url: "https://cdn.example.org/slide1.jpg", kind: "image", source: "studio", order: 0 },
        { id: "m2", url: "https://cdn.example.org/slide2.jpg", kind: "image", source: "studio", order: 1 },
      ],
      editorialStage: "pending_approval",
      status: "pending_approval",
      scheduledFor: "2026-07-05T18:00:00.000Z",
      campaignName: "Férias de Julho",
      targetUrl: "https://waesy.com.br/app/excelencia-tour",
      utmSource: "instagram",
      utmMedium: "social_feed",
      utmCampaign: "ferias_julho",
      brandDnaApplied: true,
    });

    expect(created.store_id).toBe(storeA);
    expect(created.channels).toEqual(["instagram_feed", "whatsapp_campaign", "app_vitrine"]);
    expect(created.media_items).toHaveLength(2);
    expect(created.editorial_stage).toBe("pending_approval");
    expect(created.status).toBe("pending_approval");
    expect(created.campaign_name).toBe("Férias de Julho");

    // 3. Isolamento multi-tenant: Store B não enxerga nem altera post da Store A
    expect(await _listScheduledPostsForStore(db, storeB)).toEqual([]);
    await expect(
      _updateEditorialStageForStore(
        db,
        storeB,
        { id: "attacker", name: "Outro Tenant" },
        { postId: created.id, reviewAction: "approve" },
      ),
    ).rejects.toThrow(/não encontrada/i);

    // 4. Gestor pede ajuste com comentário -> volta para Em Produção / Rascunho
    const adjusted = await _updateEditorialStageForStore(
      db,
      storeA,
      { id: "mgr-1", name: "Gestor Comercial" },
      { postId: created.id, reviewAction: "request_changes", comment: "Incluir parcelamento em 10x" },
    );
    expect(adjusted.editorial_stage).toBe("in_production");
    expect(adjusted.status).toBe("draft");
    expect(adjusted.approval_comment).toBe("Incluir parcelamento em 10x");
    expect(adjusted.approval_history?.length).toBeGreaterThanOrEqual(2);

    // 5. Atualizar legenda e aprovar -> Agendado
    const edited = await _updateScheduledPostForStore(db, storeA, {
      postId: created.id,
      title: "Férias de Julho em Bariloche (10x)",
      content: "Pacote completo em até 10x sem juros.",
      type: "product_drop",
      channels: ["instagram_feed", "whatsapp_campaign", "app_vitrine"],
      editorialStage: "pending_approval",
      status: "pending_approval",
      scheduledFor: "2026-07-05T18:00:00.000Z",
    });
    expect(edited.title).toContain("10x");

    const approved = await _updateEditorialStageForStore(
      db,
      storeA,
      { id: "mgr-1", name: "Gestor Comercial" },
      { postId: created.id, reviewAction: "approve", comment: "Liberado para disparo" },
    );
    expect(approved.editorial_stage).toBe("scheduled");
    expect(approved.status).toBe("scheduled");
    expect(approved.approved_by_profile_id).toBe("mgr-1");

    // 6. Reagendar via calendário (drag-and-drop)
    const rescheduled = await _reschedulePostForStore(
      db,
      storeA,
      created.id,
      "2026-07-08T18:00:00.000Z",
    );
    expect(rescheduled.success).toBe(true);
    const afterReschedule = await _listScheduledPostsForStore(db, storeA);
    expect(afterReschedule[0].scheduled_for).toBe("2026-07-08T18:00:00.000Z");

    // 7. Excluir post
    await _deleteScheduledPostForStore(db, storeA, created.id);
    expect(await _listScheduledPostsForStore(db, storeA)).toEqual([]);
  });

  it("valida motor sazonal por nicho, gerador de UTM, regras Brand DNA (do_words/dont_words) e mapeamento na sidebar Vitrine", () => {
    // Sazonais de Julho (Férias de Julho + Inverno Turismo) e Novembro (Black Friday)
    const julyTourism = getSeasonalOpportunitiesForMonth(2026, 6, "tourism");
    expect(julyTourism.some((e) => e.key === "ferias_de_julho")).toBe(true);
    expect(julyTourism.some((e) => e.key === "neve_serra_gaucha")).toBe(true);

    const novRetail = getSeasonalOpportunitiesForMonth(2026, 10, "retail");
    expect(novRetail.some((e) => e.key === "black_friday")).toBe(true);

    const mayAll = getSeasonalOpportunitiesForMonth(2026, 4, "retail");
    expect(mayAll.some((e) => e.key === "dia_das_maes")).toBe(true);

    // UTM builder
    const utm = buildEditorialUtmUrl({
      target_url: "https://waesy.com.br/app/excelencia-tour",
      utm_source: "instagram",
      utm_medium: "social_feed",
      campaign_name: "Férias de Julho",
      utm_content: "carrossel_1",
    });
    expect(utm).toContain("utm_source=instagram");
    expect(utm).toContain("utm_medium=social_feed");
    expect(utm).toContain("utm_campaign=ferias_de_julho");
    expect(utm).toContain("utm_content=carrossel_1");

    // Brand DNA copy: respeita do_words e remove dont_words
    const sanitized = sanitizeTextAgainstDontWords("Oferta baratinho imperdível exclusiva", [
      "baratinho",
    ]);
    expect(sanitized.toLowerCase()).not.toContain("baratinho");

    const draft = composeDeterministicBrandDnaCopy({
      brand: {
        companyName: "Excelência Tour",
        archetype: "O Explorador",
        toneOfVoice: "Consultivo e seguro",
        doWords: ["exclusivo", "roteiro"],
        dontWords: ["baratinho"],
        contentPillars: ["Destinos de Inverno"],
      },
      topic: "Pacote Bariloche baratinho",
      channels: ["instagram_feed", "whatsapp_campaign"],
      seasonalLabel: "Férias de Julho",
    });
    expect(draft.caption.toLowerCase()).not.toContain("baratinho");
    expect(draft.caption.toLowerCase()).toContain("exclusivo");
    expect(draft.hashtags.length).toBeGreaterThan(0);

    // Navegação: /workspace/cms/calendario presente no supermódulo Marketing (Estratégia & Planejamento) em Turismo e Varejo
    for (const seg of ["tourism", "retail"]) {
      const pillars = getMasterSidebarPillars(
        resolveWorkspaceNavigation({ segment: seg }, { userRole: "owner" }),
        { segment: seg },
      );
      const marketing = pillars.find((p) => p.id === "marketing");
      expect(marketing).toBeDefined();
      const strategyGroup = marketing?.groups.find((g) => g.label === "Estratégia & Planejamento");
      expect(strategyGroup).toBeDefined();
      expect(
        strategyGroup?.items.some(
          (i) => i.path === "/workspace/cms/calendario" && i.label === "Calendário Editorial",
        ),
      ).toBe(true);
    }

    // Próximas datas sazonais (planejamento antecipado)
    const upcoming = getUpcomingSeasonalOpportunities(new Date(2026, 4, 1), "tourism", 5);
    expect(upcoming.length).toBeGreaterThanOrEqual(3);
    expect(upcoming.some((e) => e.key === "dia_das_maes")).toBe(true);

    // Integração bidirecional do CarouselStudioEditor com o Calendário Editorial
    const carouselEditorSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/studio/carousel-studio-editor.tsx"),
      "utf8",
    );
    expect(carouselEditorSrc).toContain("onScheduleToCalendar");
    expect(carouselEditorSrc).toContain("schedulePost");
  });

  it("valida criação de tarefa no Pipe, sincronização de campanha WhatsApp, métricas UTM reais por store_id e fallback pré-migração em events", async () => {
    const storeA = "aaaaaaaa-1111-4111-8111-111111111111";
    const storeB = "bbbbbbbb-2222-4222-8222-222222222222";
    const waInstanceA = "cccccccc-3333-4333-8333-333333333333";

    const tables: Record<string, any[]> = {
      events: [],
      stories: [],
      workspace_tasks: [],
      whatsapp_channel_instances: [
        { id: waInstanceA, store_id: storeA, provider: "evolution_api", is_active: true },
      ],
      whatsapp_campaigns: [],
      whatsapp_lead_conversions: [
        { id: "c1", store_id: storeA, utm_campaign: "ferias_julho", status: "initiated" },
        { id: "c2", store_id: storeA, utm_campaign: "ferias_julho", status: "converted" },
        { id: "c3", store_id: storeB, utm_campaign: "ferias_julho", status: "converted" },
      ],
      leads_crm: [
        { id: "l1", store_id: storeA, source: "instagram", custom_fields: { utm_campaign: "ferias_julho" }, metadata: {} },
        { id: "l2", store_id: storeB, source: "instagram", custom_fields: { utm_campaign: "ferias_julho" }, metadata: {} },
      ],
    };

    let seq = 1;
    // Simula banco ANTES de aplicar a migração editorial_calendar_posts (retorna erro 42P01)
    const preMigrationDb = {
      from(table: string) {
        let op: "select" | "insert" | "update" | "delete" = "select";
        let payload: any = null;
        const eqFilters: Array<[string, any]> = [];
        let expectSingle = false;
        let expectMaybeSingle = false;

        const execute = () => {
          if (table === "editorial_calendar_posts") {
            return {
              data: null,
              error: { code: "42P01", message: 'relation "editorial_calendar_posts" does not exist' },
            };
          }
          const arr = tables[table] || [];
          const matches = (r: any) => eqFilters.every(([col, val]) => r[col] === val);
          if (op === "insert") {
            const row = { id: `row-${seq++}`, created_at: "2026-11-28T10:00:00.000Z", ...payload };
            arr.push(row);
            tables[table] = arr;
            return { data: expectSingle || expectMaybeSingle ? row : [row], error: null };
          }
          if (op === "update") {
            const updated: any[] = [];
            for (let i = 0; i < arr.length; i += 1) {
              if (matches(arr[i])) {
                arr[i] = { ...arr[i], ...payload };
                updated.push(arr[i]);
              }
            }
            return { data: expectSingle || expectMaybeSingle ? updated[0] || null : updated, error: null };
          }
          if (op === "delete") {
            tables[table] = arr.filter((r) => !matches(r));
            return { data: null, error: null };
          }
          const found = arr.filter(matches);
          return { data: expectSingle || expectMaybeSingle ? found[0] || null : found, error: null };
        };

        const chain: any = {
          select: () => chain,
          insert: (p: any) => {
            op = "insert";
            payload = p;
            return chain;
          },
          update: (p: any) => {
            op = "update";
            payload = p;
            return chain;
          },
          delete: () => {
            op = "delete";
            return chain;
          },
          eq: (col: string, val: any) => {
            eqFilters.push([col, val]);
            return chain;
          },
          not: () => chain,
          order: () => chain,
          limit: () => chain,
          single: () => {
            expectSingle = true;
            return Promise.resolve(execute());
          },
          maybeSingle: () => {
            expectMaybeSingle = true;
            return Promise.resolve(execute());
          },
          then: (resolve: any) => Promise.resolve(resolve(execute())),
        };
        return chain;
      },
    };

    // 1. Cria publicação no modo retrocompatível (events) com UTM
    const created = await _createScheduledPostForStore(preMigrationDb, storeA, "u1", {
      title: "Campanha Férias Julho",
      content: "Condições exclusivas",
      type: "ad_campaign",
      channels: ["instagram_feed", "whatsapp_campaign"],
      editorialStage: "in_production",
      status: "draft",
      scheduledFor: "2026-07-05T18:00:00.000Z",
      campaignName: "Férias Julho",
      utmCampaign: "ferias_julho",
    });
    expect(created.storage_source).toBe("events");

    // 2. Cria tarefa real no Pipe e verifica vínculo persistido no fallback events
    const task = await _createEditorialPipeTaskForStore(preMigrationDb, storeA, "u1", {
      postId: created.id,
      title: created.title,
      channels: created.channels,
      scheduledFor: created.scheduled_for,
      assigneeRole: "designer",
    });
    expect(task.taskId).toBeTruthy();
    expect(tables.workspace_tasks).toHaveLength(1);
    expect(tables.workspace_tasks[0].store_id).toBe(storeA);

    // 3. Sincroniza campanha no WhatsApp via createWhatsAppCampaignForStore (isolamento store_id)
    const wa = await _syncEditorialPostToWhatsAppCampaignForStore(preMigrationDb, storeA, "u1", {
      postId: created.id,
      channelInstanceId: waInstanceA,
      name: "Férias Julho WhatsApp",
      messageText: "Confira os pacotes de julho!",
      scheduledFor: created.scheduled_for,
    });
    expect(wa.campaignId).toBeTruthy();
    expect(tables.whatsapp_campaigns).toHaveLength(1);
    expect(tables.whatsapp_campaigns[0].store_id).toBe(storeA);

    // Tentativa cross-tenant na instância da Store A pela Store B deve ser bloqueada
    await expect(
      _syncEditorialPostToWhatsAppCampaignForStore(preMigrationDb, storeB, "attacker", {
        postId: created.id,
        channelInstanceId: waInstanceA,
        name: "Invasão",
        messageText: "Bloqueado",
      }),
    ).rejects.toThrow(/não está ativa/i);

    // 4. Métricas reais de UTM (Store A tem 2 cliques + 2 leads; Store B não vaza para Store A)
    const metricsA = await _computeEditorialUtmMetricsForStore(preMigrationDb, storeA, ["ferias_julho"]);
    expect(metricsA.ferias_julho).toEqual({ clicks: 2, leads: 2 });

    // 5. Releitura preserva linked_task_id, linked_whatsapp_campaign_id e utm_metrics reais
    const listedA = await _listScheduledPostsForStore(preMigrationDb, storeA);
    expect(listedA).toHaveLength(1);
    expect(listedA[0].linked_task_id).toBe(task.taskId);
    expect(listedA[0].linked_whatsapp_campaign_id).toBe(wa.campaignId);
    expect(listedA[0].utm_metrics).toEqual({ clicks: 2, leads: 2 });
  });
});
