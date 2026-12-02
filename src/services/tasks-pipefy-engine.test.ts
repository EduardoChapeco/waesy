import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  TASK_ATTACHMENT_MAX_BYTES,
  classifyTaskMediaKind,
  computeNextRecurrenceDate,
  computeTaskSlaState,
  evaluatePhaseTransition,
  extractMentionedProfileIds,
  resolveCanonicalStatusForPhase,
  resolveTagTokenClasses,
  validateTaskAttachmentFile,
  validateTaskExternalUrl,
} from "@/lib/tasks/pipe-engine";
import {
  STAFF_ROLES,
  assertStoreAccess,
  type ServerIdentity,
} from "@/lib/identity-core";

const ROOT = path.resolve(process.cwd());
const readRepo = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("Pipefy Task Dossier & Pipe Engine — Regras de Fase, WIP, Mídia, SLA e Isolamento", () => {
  describe("1. Validação de Upload Multi-Mídia & Links Externos", () => {
    it("aceita imagens, PDF, DOCX, XLSX, CSV, áudios e vídeos dentro do limite de 20MB", () => {
      const allowed = [
        { name: "foto.png", type: "image/png", size: 500_000, kind: "image" },
        { name: "contrato.pdf", type: "application/pdf", size: 2_400_000, kind: "pdf" },
        {
          name: "briefing.docx",
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          size: 300_000,
          kind: "document",
        },
        {
          name: "orcamento.xlsx",
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          size: 150_000,
          kind: "document",
        },
        { name: "planilha.csv", type: "text/csv", size: 42_000, kind: "document" },
        { name: "gravacao.mp3", type: "audio/mpeg", size: 1_200_000, kind: "audio" },
        { name: "demo.mp4", type: "video/mp4", size: 8_000_000, kind: "video" },
      ] as const;

      for (const sample of allowed) {
        const res = validateTaskAttachmentFile({
          name: sample.name,
          type: sample.type,
          size: sample.size,
        });
        expect(res.valid).toBe(true);
        if (res.valid) {
          expect(res.mediaKind).toBe(sample.kind);
        }
      }
    });

    it("rejeita arquivos acima de 20MB, vazios ou executáveis bloqueados", () => {
      const oversize = validateTaskAttachmentFile({
        name: "video-gigante.mp4",
        type: "video/mp4",
        size: TASK_ATTACHMENT_MAX_BYTES + 1,
      });
      expect(oversize.valid).toBe(false);

      const empty = validateTaskAttachmentFile({
        name: "vazio.pdf",
        type: "application/pdf",
        size: 0,
      });
      expect(empty.valid).toBe(false);

      const executable = validateTaskAttachmentFile({
        name: "payload.exe",
        type: "application/x-msdownload",
        size: 1024,
      });
      expect(executable.valid).toBe(false);
    });

    it("classifica corretamente mídias e valida URLs externas (http/https)", () => {
      expect(classifyTaskMediaKind("audio/ogg", "nota.ogg")).toBe("audio");
      expect(classifyTaskMediaKind("video/webm", "clip.webm")).toBe("video");

      const okUrl = validateTaskExternalUrl("https://docs.waesy.com/manual?v=2");
      expect(okUrl.valid).toBe(true);
      if (okUrl.valid) {
        expect(okUrl.domain).toBe("docs.waesy.com");
      }

      const okAutoScheme = validateTaskExternalUrl("waesy.com.br/pipe");
      expect(okAutoScheme.valid).toBe(true);

      const badJs = validateTaskExternalUrl("javascript:alert(1)");
      expect(badJs.valid).toBe(false);

      const badEmpty = validateTaskExternalUrl("   ");
      expect(badEmpty.valid).toBe(false);
    });
  });

  describe("2. Motor de Regras de Fase (Pipe Gates) & Limite WIP", () => {
    it("bloqueia avanço quando checklist não está 100%, sem anexo, sem responsável ou WIP excedido", () => {
      const evalBlocked = evaluatePhaseTransition({
        task: {
          id: "task-1",
          status: "in_progress",
          description: "",
          due_date: null,
          assigned_to_profile_id: null,
          assignee_ids: [],
          workspace_task_checklists: [
            { is_completed: true },
            { is_completed: false },
          ],
          workspace_task_attachments: [],
          workspace_task_comments: [],
        },
        targetStage: {
          stage_key: "done",
          title: "Concluído",
          purpose: "won",
          wip_limit: 2,
          phase_rules: {
            require_assignee: true,
            require_attachment: true,
            require_checklist_complete: true,
            require_due_date: true,
            require_description: true,
            require_comment: true,
          },
        },
        targetStageCurrentCount: 2,
      });

      expect(evalBlocked.allowed).toBe(false);
      expect(evalBlocked.violations).toHaveLength(7);
      const joined = evalBlocked.violations.join(" | ");
      expect(joined).toContain("Limite WIP");
      expect(joined).toContain("responsável");
      expect(joined).toContain("Anexe");
      expect(joined).toContain("checklist");
      expect(joined).toContain("data de entrega");
      expect(joined).toContain("descrição");
      expect(joined).toContain("comentário");
    });

    it("permite avanço quando todas as regras da fase e WIP são atendidos", () => {
      const evalOk = evaluatePhaseTransition({
        task: {
          id: "task-2",
          status: "in_progress",
          description: "Validado pelo jurídico e financeiro",
          due_date: "2026-12-01T18:00:00.000Z",
          assignee_ids: ["00000000-0000-4000-8000-000000000001"],
          workspace_task_checklists: [
            { is_completed: true },
            { is_completed: true },
          ],
          workspace_task_attachments: [{ id: "att-1" }],
          workspace_task_comments: [{ id: "c-1", event_type: "comment" }],
        },
        targetStage: {
          stage_key: "done",
          title: "Concluído",
          purpose: "won",
          wip_limit: 5,
          phase_rules: {
            require_assignee: true,
            require_attachment: true,
            require_checklist_complete: true,
            require_due_date: true,
            require_description: true,
            require_comment: true,
          },
        },
        targetStageCurrentCount: 1,
      });

      expect(evalOk.allowed).toBe(true);
      expect(evalOk.violations).toHaveLength(0);
    });

    it("mapeia fases customizadas de Pipe para status canônicos do banco", () => {
      expect(resolveCanonicalStatusForPhase("col_triagem", "inbox")).toBe("todo");
      expect(resolveCanonicalStatusForPhase("col_em_producao", "in_progress")).toBe("in_progress");
      expect(resolveCanonicalStatusForPhase("col_qa", "review")).toBe("review");
      expect(resolveCanonicalStatusForPhase("col_entregue", "won")).toBe("done");
      expect(resolveCanonicalStatusForPhase("col_cancelado", "archived")).toBe("archived");
    });
  });

  describe("3. SLA, Expiração, Recorrência, Menções (@membro) & Tags com Tokens", () => {
    it("calcula SLA corretamente para concluída, expirada, atrasada, SLA da fase excedido e no prazo", () => {
      const nowMs = new Date("2026-11-23T15:00:00.000Z").getTime();

      expect(computeTaskSlaState({ status: "done" }, 60, nowMs)?.code).toBe("done");
      expect(
        computeTaskSlaState({ status: "in_progress", expires_at: "2026-11-22T10:00:00.000Z" }, 60, nowMs)?.code,
      ).toBe("expired");
      expect(
        computeTaskSlaState({ status: "in_progress", due_date: "2026-11-21T12:00:00.000Z" }, 60, nowMs)?.code,
      ).toBe("overdue");
      expect(
        computeTaskSlaState(
          {
            status: "in_progress",
            due_date: "2026-11-26T18:00:00.000Z",
            phase_entered_at: "2026-11-23T10:00:00.000Z",
          },
          120,
          nowMs,
        )?.code,
      ).toBe("sla_breached");
      expect(
        computeTaskSlaState({ status: "todo", due_date: "2026-11-30T18:00:00.000Z" }, 1440, nowMs)?.code,
      ).toBe("on_track");
    });

    it("calcula próxima ocorrência recorrente pulando finais de semana em 'weekdays'", () => {
      const friday = "2026-11-20T14:00:00.000Z"; // Sexta-feira
      const nextWeekday = computeNextRecurrenceDate(friday, "weekdays");
      expect(nextWeekday).not.toBeNull();
      expect(new Date(nextWeekday!).getDay()).toBe(1); // Segunda-feira

      const nextWeekly = computeNextRecurrenceDate(friday, "weekly");
      expect(nextWeekly?.startsWith("2026-11-27")).toBe(true);

      expect(computeNextRecurrenceDate(friday, "none")).toBeNull();
    });

    it("extrai menções @membro correspondentes à equipe da loja", () => {
      const staff = [
        { id: "u-1", full_name: "Ana Carolina" },
        { id: "u-2", full_name: "Bruno Mendes" },
      ];
      const ids = extractMentionedProfileIds("Favor @Ana revisar e copiar @Bruno Mendes", staff);
      expect(ids).toEqual(["u-1", "u-2"]);
    });

    it("resolve cores de tags exclusivamente com tokens semânticos (zero HEX literal)", () => {
      const classes = resolveTagTokenClasses("Financeiro");
      expect(classes).not.toMatch(/#[0-9a-fA-F]{3,8}/);
      expect(classes).toContain("bg-");
      expect(classes).toContain("text-");
    });
  });

  describe("4. Isolamento Estrito Multi-Tenant (store_id), Safe-Area & Contrato SQL/BFF", () => {
    it("bloqueia acesso cross-tenant via assertStoreAccess quando operador da Loja A solicita Loja B", () => {
      const storeA = "11111111-1111-4111-8111-111111111111";
      const storeB = "22222222-2222-4222-8222-222222222222";
      const identity: ServerIdentity = {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        role: "manager",
        store_id: storeA,
        memberships: [{ store_id: storeA, role: "manager" }],
      };

      expect(() => assertStoreAccess(identity, STAFF_ROLES, storeA)).not.toThrow();
      expect(() => assertStoreAccess(identity, STAFF_ROLES, storeB)).toThrow(
        /Insufficient permissions for store/,
      );
    });

    it("exige requireTaskStoreAccess(data.store_id) em todos os handlers e cobre automações de fase, vencimento e CRM/Clientes", () => {
      const src = readRepo("src/services/tasks.functions.ts");
      expect(src).toContain("assertStoreAccess(identity, STAFF_ROLES, storeId)");
      expect(src).toContain("verifyTaskBelongsToStore");
      expect(src).toContain("export const moveTaskToPhase");
      expect(src).toContain("export const processOverdueTaskAutomations");
      expect(src).toContain("overdue_notified_day");
      expect(src).toContain("automations_triggered: automationsTriggered");
      expect(src).toContain("customer_crm_synced");
      expect(src).toContain("export const restoreWorkspaceTask");
      expect(src).toContain("export const duplicateWorkspaceTask");
      expect(src).toContain("export const deleteChecklistItem");
      expect(src).toContain("export const reorderChecklistItems");
      expect(src).toContain("export const listTaskWorkspaceResources");
      // Nenhum handler deve usar o antigo assertStoreAccess(identity) sem storeId
      expect(src).not.toMatch(/assertStoreAccess\(identity\)\s*;/);
    });

    it("mantém folga pr-16, Realtime de comentários, vínculo customers_crm e favicon com fallback seguro", () => {
      const newModal = readRepo("src/components/tasks/new-task-modal.tsx");
      const detailSheet = readRepo("src/components/tasks/task-detail-sheet.tsx");
      const mediaLinks = readRepo("src/components/tasks/task-media-and-links.tsx");

      expect(newModal).toContain("pl-6 pr-16 pt-5 pt-safe-modal");
      expect(detailSheet).toContain("pl-6 pr-16 pt-4 pt-safe-modal");
      expect(detailSheet).toContain("Desfazer");
      expect(detailSheet).toContain("restoreWorkspaceTask");
      expect(detailSheet).toContain("workspace_task_comments");
      expect(detailSheet).toContain("postgres_changes");
      expect(detailSheet).toContain("Cliente CRM vinculado");
      expect(mediaLinks).toContain("LinkDomainFavicon");
      expect(mediaLinks).toContain("onError={() => setFailed(true)}");
    });

    it("valida migration retrocompatível com FORCE ROW LEVEL SECURITY, WITH CHECK e bucket task-attachments isolado por store_id", () => {
      const sql = readRepo(
        "supabase/migrations/20270628000000_tasks_pipefy_dossier_and_pipe_engine.sql",
      );
      expect(sql).toContain("ADD COLUMN IF NOT EXISTS expires_at");
      expect(sql).toContain("ADD COLUMN IF NOT EXISTS assignee_ids");
      expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.workspace_task_attachments");
      expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
      expect(sql).toContain("FORCE ROW LEVEL SECURITY");
      expect(sql).toContain("WITH CHECK");
      expect(sql).toContain("task-attachments");
      expect(sql).toContain("(storage.foldername(name))[1] = 'stores'");
    });

    it("garante Módulo Master de Tarefas, bulkUpdateWorkspaceTasks, duplicação completa e ferramentas diárias na UI", () => {
      const tasksFn = readRepo("src/services/tasks.functions.ts");
      const tarefasRoute = readRepo("src/routes/workspace.tarefas.tsx");
      const listComp = readRepo("src/components/tasks/task-list-spreadsheet.tsx");
      const newModal = readRepo("src/components/tasks/new-task-modal.tsx");

      expect(tasksFn).toContain("export const bulkUpdateWorkspaceTasks");
      expect(tasksFn).toContain("BulkUpdateTasksSchema");
      expect(tasksFn).toContain("extendedClonePayload");

      expect(tarefasRoute).toContain("handleQuickAdd");
      expect(tarefasRoute).toContain("handleBulkAction");
      expect(tarefasRoute).toContain("handleExportCsv");
      expect(tarefasRoute).toContain("activeTimerTask");
      expect(tarefasRoute).toContain("Minhas");
      expect(tarefasRoute).toContain("Atrasadas");

      expect(listComp).toContain("selectedIds");
      expect(listComp).toContain("onToggleSelectAll");
      expect(newModal).toContain("QUICK_TASK_TEMPLATES");
    });
  });
});
