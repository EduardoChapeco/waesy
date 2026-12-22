import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  CARD_COLOR_PRESETS,
  SEED_WORKSPACE_LABELS,
  SELECTABLE_CARD_COLORS,
  buildGoogleMapsSearchUrl,
  detectProjectTimelineConflicts,
  groupChecklistItems,
  normalizeTaskCardCover,
  normalizeTaskLocation,
  parseChecklistGroupAndTitle,
  resolveCardColorPreset,
} from "@/lib/tasks/card-appearance";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf-8");
}

describe("Kanban Super Cards, Projetos, Inbox Omnichannel e Propagação Sistêmica", () => {
  it("normaliza capas de cor e imagem sem hex literal nos tokens", () => {
    for (const token of SELECTABLE_CARD_COLORS) {
      const preset = CARD_COLOR_PRESETS[token];
      expect(preset).toBeDefined();
      const allClasses = [
        preset.headerBarClass,
        preset.swatchClass,
        preset.fullCardClass,
        preset.fullBorderClass,
        preset.labelPillClass,
        preset.stripeClass,
        preset.dotClass,
      ].join(" ");
      expect(allClasses).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    }

    expect(normalizeTaskCardCover(null)).toBeNull();
    expect(normalizeTaskCardCover({ mode: "none", kind: "color", colorToken: "primary" })).toBeNull();
    expect(normalizeTaskCardCover({ mode: "header", kind: "color", colorToken: "none" })).toBeNull();

    const colorCover = normalizeTaskCardCover({
      mode: "full",
      kind: "color",
      colorToken: "success",
    });
    expect(colorCover).toMatchObject({
      mode: "full",
      kind: "color",
      colorToken: "success",
      imageUrl: null,
      attachmentId: null,
    });

    const imageCover = normalizeTaskCardCover({
      mode: "header",
      kind: "image",
      imageUrl: "https://cdn.waesy.com.br/covers/card.webp",
      colorToken: "info",
    });
    expect(imageCover?.kind).toBe("image");
    expect(imageCover?.imageUrl).toBe("https://cdn.waesy.com.br/covers/card.webp");
    expect(resolveCardColorPreset("unknown-token").token).toBe("primary");
  });

  it("agrupa múltiplos checklists nomeados pela coluna nativa group_name", () => {
    expect(parseChecklistGroupAndTitle({ title: "Validar passaporte", group_name: "Documentos" })).toEqual({
      groupName: "Documentos",
      cleanTitle: "Validar passaporte",
    });

    const groups = groupChecklistItems([
      { id: "1", title: "Item simples", is_completed: true },
      { id: "2", title: "Passaporte", group_name: "Documentos", is_completed: true },
      { id: "3", title: "Seguro viagem", group_name: "Documentos", is_completed: false },
    ]);

    expect(groups).toHaveLength(2);
    expect(groups[0].groupName).toBe("Checklist");
    expect(groups[0].pct).toBe(100);
    expect(groups[1].groupName).toBe("Documentos");
    expect(groups[1].items.map((i) => i.displayTitle)).toEqual(["Passaporte", "Seguro viagem"]);
    expect(groups[1].pct).toBe(50);
  });

  it("normaliza localização canônica (com lat/lng ou endereço) e gera URL segura do Google Maps", () => {
    expect(normalizeTaskLocation(null)).toBeNull();
    expect(normalizeTaskLocation({ address: "   " })).toBeNull();

    const loc = normalizeTaskLocation({
      label: "Aeroporto",
      address: "Av. Santos Dumont, 100",
      city: "Florianópolis - SC",
      lat: -27.6703,
      lng: -48.5525,
    });
    expect(loc?.label).toBe("Aeroporto");
    expect(loc?.lat).toBe(-27.6703);
    expect(buildGoogleMapsSearchUrl(loc!)).toContain("google.com/maps/search");
  });

  it("garante zero fallbacks legados em stores.settings, zero IDs default-* e seed real no banco", () => {
    expect(SEED_WORKSPACE_LABELS.length).toBeGreaterThanOrEqual(5);
    for (const seed of SEED_WORKSPACE_LABELS) {
      expect((seed as any).id).toBeUndefined();
    }

    const bffSrc = readRepoFile("src/services/task-projects-and-inbox.functions.ts");
    expect(bffSrc).not.toContain("workspace_projects_fallback");
    expect(bffSrc).not.toContain("workspace_task_labels_fallback");
    expect(bffSrc).not.toContain("default-");
    expect(bffSrc).toContain("workspace_inbox_dismissals");
    expect(bffSrc).toContain("dismissTaskInboxItem");
  });

  it("garante contrato correto de uploadStoreMedia em bucket público estável (Storage F7) na capa de card/projeto e ausência de mocks em widgets", () => {
    const coverPickerSrc = readRepoFile("src/components/tasks/task-card-cover-picker.tsx");
    expect(coverPickerSrc).toContain("fileName:");
    expect(coverPickerSrc).toContain("fileType:");
    expect(coverPickerSrc).toContain("base64Data");
    expect(coverPickerSrc).toContain('bucket: "store-assets"');
    expect(coverPickerSrc).toContain("storeId");

    const projSidebarSrc = readRepoFile("src/components/tasks/task-projects-sidebar.tsx");
    expect(projSidebarSrc).toContain('bucket: "store-assets"');
    expect(projSidebarSrc).toContain("listProjectBridgeOptions");
    expect(projSidebarSrc).toContain("linked_travel_project_id");
    expect(projSidebarSrc).toContain("linked_copilot_project_id");
    expect(projSidebarSrc).toContain("linked_studio_project_id");

    const widgetSrc = readRepoFile("src/components/widgets/TaskDetailSheet.tsx");
    expect(widgetSrc).not.toContain("Arquiteto de IA");
    expect(widgetSrc).not.toContain("Auditor Visual");
  });

  it("garante SELECTs nativos, notificações de watcher_ids, sort_order, deleteChecklistGroup e templates em tasks.functions.ts", () => {
    const tasksSrc = readRepoFile("src/services/tasks.functions.ts");
    expect(tasksSrc).toContain("project_id");
    expect(tasksSrc).toContain("watcher_ids");
    expect(tasksSrc).toContain("label_ids");
    expect(tasksSrc).toContain("card_cover");
    expect(tasksSrc).toContain("source_email_thread_id");
    expect(tasksSrc).toContain("source_form_submission_id");
    expect(tasksSrc).toContain("export const reorderTasksInColumn");
    expect(tasksSrc).toContain("export const deleteChecklistGroup");
    expect(tasksSrc).toContain("export const createTaskFromTemplate");
    expect(tasksSrc).toContain("export const recordTaskApproval");
    expect(tasksSrc).toContain("notifyProfileRecipients");

    const detailSrc = readRepoFile("src/components/tasks/task-detail-sheet.tsx");
    expect(detailSrc).toContain("presenceState");
    expect(detailSrc).toContain("recordTaskApproval");
    expect(detailSrc).toContain("renameChecklistGroup");

    const tarefasSrc = readRepoFile("src/routes/workspace.tarefas.tsx");
    expect(tarefasSrc).toContain("tasks-board-presence:");
    expect(tarefasSrc).toContain("projectsHomeOpen");

    const chatViewSrc = readRepoFile("src/components/chat/structured-message-view.tsx");
    expect(chatViewSrc).toContain("/workspace/tarefas?taskId=");
  });

  it("detecta conflitos reais de cronograma (sobreposição de responsável e estouro de prazo do projeto)", () => {
    const conflicts = detectProjectTimelineConflicts(
      [
        {
          id: "t1",
          title: "Emissão de bilhetes",
          status: "in_progress",
          start_date: "2026-12-22T09:00:00Z",
          due_date: "2026-12-25T18:00:00Z",
          assigned_to_profile_id: "u1",
        },
        {
          id: "t2",
          title: "Conferência de vistos",
          status: "todo",
          start_date: "2026-12-24T09:00:00Z",
          due_date: "2026-12-28T18:00:00Z",
          assigned_to_profile_id: "u1",
        },
        {
          id: "t3",
          title: "Tarefa já concluída",
          status: "done",
          start_date: "2026-12-22T09:00:00Z",
          due_date: "2026-12-30T18:00:00Z",
          assigned_to_profile_id: "u1",
        },
      ],
      "2026-12-26T18:00:00Z",
    );

    expect(conflicts.some((c) => c.kind === "assignee_overlap")).toBe(true);
    expect(conflicts.some((c) => c.kind === "exceeds_project_due" && c.taskIds.includes("t2"))).toBe(true);
    expect(conflicts.some((c) => c.taskIds.includes("t3"))).toBe(false);
  });

  it("garante roteamento nativo de E-mail IA e Formulários para o Inbox de Tarefas e link bidirecional", () => {
    const emailSrc = readRepoFile("src/services/corporate-email.functions.ts");
    expect(emailSrc).toContain("task_id");
    expect(emailSrc).toContain("isTaskMailboxRouted");
    expect(emailSrc).toContain("source_email_thread_id");

    const emailPaneSrc = readRepoFile("src/components/email/CorporateEmailInboxPane.tsx");
    expect(emailPaneSrc).toContain("activeThread.task_id");
    expect(emailPaneSrc).toContain("/workspace/tarefas?taskId=");

    const formsSrc = readRepoFile("src/services/lead-forms.functions.ts");
    expect(formsSrc).toContain("routing_target");
    expect(formsSrc).toContain("source_form_submission_id");
    expect(formsSrc).toContain("task_inbox");

    const formsUiSrc = readRepoFile("src/routes/workspace.marketing.formularios.tsx");
    const formsAutomationSrc = readRepoFile("src/features/lead-forms/components/lead-form-automation-panel.tsx");
    expect(formsUiSrc).toContain("builderState.routingTarget");
    expect(formsAutomationSrc).toContain("Destino das Respostas");
    expect(formsUiSrc).toContain("routing_target:");
  });

  it("garante propagação completa para MCP/Copilot (tasks, projects e inbox triage) com risco registrado", () => {
    const analyticsTools = readRepoFile("src/registries/mcp-workspace-analytics-tools.ts");
    expect(analyticsTools).toContain("workspace_projects_manage");
    expect(analyticsTools).toContain("workspace_inbox_triage");
    expect(analyticsTools).toContain("cardCover");

    const riskRegistry = readRepoFile("src/registries/ai-tools-risk-registry.ts");
    expect(riskRegistry).toContain("workspace_projects_manage");
    expect(riskRegistry).toContain("workspace_inbox_triage");

    const dbServer = readRepoFile("src/services/mcp-tools-db.server.ts");
    expect(dbServer).toContain("workspace_projects_manage:");
    expect(dbServer).toContain("workspace_inbox_triage:");
    expect(dbServer).toContain("activeProjectsCount");
    expect(dbServer).toContain("inboxPendingCount");
    expect(dbServer).not.toContain('inbox_status: "triaged"');
    expect(dbServer).toContain('onConflict: "store_id,kind,source_id"');
  });

  it("garante RLS ENABLE + FORCE + WITH CHECK, pontes de projetos e backfill SQL idempotente na migration", () => {
    const sql = readRepoFile("supabase/migrations/20270913000000_kanban_projects_supercards_and_inbox.sql");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("FORCE ROW LEVEL SECURITY");
    expect(sql).toContain("WITH CHECK");
    expect(sql).toContain("workspace_projects");
    expect(sql).toContain("workspace_task_labels");
    expect(sql).toContain("workspace_inbox_dismissals");
    expect(sql).toContain("routing_target");
    expect(sql).toContain("linked_travel_project_id");
    expect(sql).toContain("linked_copilot_project_id");
    expect(sql).toContain("linked_studio_project_id");
    expect(sql).toContain("workspace_projects_fallback");
    expect(sql).toContain("workspace_task_labels_fallback");
    expect(sql).toContain("regexp_match");
  });

  it("garante que todos os 17 Kanbans unificados usam FullViewportKanban com drag-and-drop preservando cards verticais", () => {
    const unifiedBoards = [
      "src/components/tasks/task-kanban.tsx",
      "src/components/workspace/kanban/niche-kanban-board.tsx",
      "src/components/hr/payroll-kanban-board.tsx",
      "src/components/editorial/editorial-kanban-board.tsx",
      "src/components/eventos/evento-kanban.tsx",
      "src/components/onboarding/AdminB2bOnboardingKanbanPanel.tsx",
      "src/routes/workspace.suporte.tsx",
      "src/routes/workspace.agenda.index.tsx",
      "src/routes/workspace.pedidos.trocas.tsx",
      "src/routes/workspace.advocacia.index.tsx",
      "src/routes/workspace.empregos.candidatos.tsx",
      "src/routes/workspace.pedidos.index.tsx",
      "src/routes/workspace.turismo.embarques.tsx",
      "src/routes/workspace.comercial.tsx",
      "src/routes/workspace.turismo.index.tsx",
      "src/routes/workspace.orcamentos.index.tsx",
      "src/routes/workspace.turismo.cotacoes.tsx",
    ];
    for (const rel of unifiedBoards) {
      const src = readRepoFile(rel);
      expect(src).toContain("FullViewportKanban");
      expect(src).toContain("onDropItem");
    }

    // Preservação vertical explícita (Doutrina Anti-Purga)
    expect(readRepoFile("src/routes/workspace.comercial.tsx")).toContain("<LeadCard");
    expect(readRepoFile("src/routes/workspace.comercial.tsx")).toContain("<UniversalKanbanCard");
    expect(readRepoFile("src/routes/workspace.turismo.index.tsx")).toContain("<LeadCard");
    expect(readRepoFile("src/routes/workspace.turismo.embarques.tsx")).toContain("kanban_days");
    expect(readRepoFile("src/routes/workspace.turismo.embarques.tsx")).toContain("PreBoardingPresentationStudio");
    expect(readRepoFile("src/routes/workspace.pedidos.index.tsx")).toContain("<KDSPage");
  });

  it("garante contrato SQL real nas 5 pontes de listProjectBridgeOptions (travel_projects, copilot_projects e studio_projects)", () => {
    const src = readRepoFile("src/services/task-projects-and-inbox.functions.ts");
    const bridgeIdx = src.indexOf("export const listProjectBridgeOptions");
    expect(bridgeIdx).toBeGreaterThan(-1);
    const bridgeSlice = src.slice(bridgeIdx, bridgeIdx + 2200);

    // travel_projects usa agency_id/company_id e name (não store_id nem title)
    expect(bridgeSlice).toContain('.from("travel_projects")');
    expect(bridgeSlice).toContain('.select("id, name")');
    expect(bridgeSlice).toContain('agency_id.eq.${data.store_id},company_id.eq.${data.store_id}');
    expect(bridgeSlice).not.toMatch(/from\("travel_projects"\)[\s\S]{0,120}\.eq\("store_id"/);

    // copilot_projects e studio_projects usam title (não name)
    expect(bridgeSlice).toMatch(/from\("copilot_projects"\)[\s\S]{0,80}\.select\("id, title"\)/);
    expect(bridgeSlice).toMatch(/from\("studio_projects"\)[\s\S]{0,80}\.select\("id, title"\)/);
    expect(bridgeSlice).not.toContain('.select("id, title, name")');
  });

  it("garante promoção de anexo privado para capa pública (Storage F7), cópia de checklist de modelo e lembrete de prazo", () => {
    const storageSrc = readRepoFile("src/services/storage.functions.ts");
    expect(storageSrc).toContain("export const promotePrivateAttachmentToPublicCover");
    expect(storageSrc).toContain('.default("task-attachments")');
    expect(storageSrc).toContain(".from(data.sourceBucket)");
    expect(storageSrc).toContain('.from("store-assets")');

    const tasksSrc = readRepoFile("src/services/tasks.functions.ts");
    expect(tasksSrc).toContain("export const copyChecklistFromTemplate");
    expect(tasksSrc).toContain("due_reminder_minutes");
    expect(tasksSrc).toContain("due_reminder_notified_for");

    const detailSrc = readRepoFile("src/components/tasks/task-detail-sheet.tsx");
    expect(detailSrc).toContain("promotePrivateAttachmentToPublicCover");
    expect(detailSrc).toContain("copyChecklistFromTemplate");
    expect(detailSrc).toContain("Lembrete de Prazo");
    expect(detailSrc).toContain("due_reminder_minutes");
  });

  it("garante DnD por índice vertical, Inbox mobile bottom-sheet + aba de projeto, Capa em Leads e Inbox Comercial/Turismo/CRM", () => {
    const engineSrc = readRepoFile("src/components/workspace/kanban/full-viewport-kanban.tsx");
    expect(engineSrc).toContain("onDropItemAtIndex");
    expect(engineSrc).toContain("dragOverTarget");

    const taskKanbanSrc = readRepoFile("src/components/tasks/task-kanban.tsx");
    expect(taskKanbanSrc).toContain("handleDropItemAtIndex");
    expect(taskKanbanSrc).toContain("onDropItemAtIndex={handleDropItemAtIndex}");

    const headerSrc = readRepoFile("src/components/tasks/task-project-header.tsx");
    expect(headerSrc).toContain("onOpenInbox");
    expect(headerSrc).toContain("inboxCount");

    const tarefasSrc = readRepoFile("src/routes/workspace.tarefas.tsx");
    expect(tarefasSrc).toContain('side="bottom"');
    expect(tarefasSrc).toContain("inboxCount={inboxItems.length}");

    const dossierSrc = readRepoFile("src/components/tourism/crm/TourismPipeCardDossier.tsx");
    expect(dossierSrc).toContain("TaskCardCoverPicker");
    expect(dossierSrc).toContain("handleLeadCardCoverChange");

    const commercialInboxSrc = readRepoFile(
      "src/components/workspace/crm/commercial-omnichannel-inbox-sheet.tsx",
    );
    expect(commercialInboxSrc).toContain("listCorporateEmailThreads");
    expect(commercialInboxSrc).toContain("listLeadSubmissions");
    expect(commercialInboxSrc).toContain("createLeadFromEmailThread");

    expect(readRepoFile("src/routes/workspace.comercial.tsx")).toContain(
      "CommercialOmnichannelInboxSheet",
    );
    expect(readRepoFile("src/routes/workspace.turismo.index.tsx")).toContain(
      "CommercialOmnichannelInboxSheet",
    );
    expect(readRepoFile("src/routes/workspace.crm.tsx")).toContain(
      "CommercialOmnichannelInboxSheet",
    );
    expect(readRepoFile("src/routes/workspace.crm.tsx")).toContain("TaskCardCoverPicker");
  });
});
