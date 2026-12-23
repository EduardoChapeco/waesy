import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { ListWorkspaceTasksSchema } from "@/services/tasks.functions";

function readRepo(rel: string) {
  return fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
}

describe("Isolamento Estrito entre Projetos e Tarefas (E2E Contract)", () => {
  const STORE_ID = "11111111-1111-4111-8111-111111111111";
  const PROJECT_ID = "22222222-2222-4222-8222-222222222222";

  it("valida scope ('all' | 'project_only' | 'standalone') e limit em ListWorkspaceTasksSchema", () => {
    const projectOnly = ListWorkspaceTasksSchema.parse({
      store_id: STORE_ID,
      scope: "project_only",
      limit: 500,
    });
    expect(projectOnly.scope).toBe("project_only");
    expect(projectOnly.limit).toBe(500);

    const standalone = ListWorkspaceTasksSchema.parse({
      store_id: STORE_ID,
      scope: "standalone",
    });
    expect(standalone.scope).toBe("standalone");

    const byProject = ListWorkspaceTasksSchema.parse({
      store_id: STORE_ID,
      project_id: PROJECT_ID,
      scope: "project_only",
    });
    expect(byProject.project_id).toBe(PROJECT_ID);

    expect(() =>
      ListWorkspaceTasksSchema.parse({
        store_id: STORE_ID,
        scope: "invalid_scope",
      }),
    ).toThrow();

    expect(() =>
      ListWorkspaceTasksSchema.parse({
        store_id: STORE_ID,
        limit: 9999,
      }),
    ).toThrow();
  });

  it("garante que tasks.functions.ts aplica project_only (.not) e standalone (.is) na query", () => {
    const src = readRepo("src/services/tasks.functions.ts");
    expect(src).toContain('data.scope === "project_only"');
    expect(src).toContain('.not("project_id", "is", null)');
    expect(src).toContain('data.scope === "standalone"');
    expect(src).toContain('.is("project_id", null)');
    expect(src).toContain("q.limit(data.limit)");
  });

  it("garante que workspace.projetos.index.tsx só exibe tarefas vinculadas a projetos e não age como dashboard de tarefas", () => {
    const src = readRepo("src/routes/workspace.projetos.index.tsx");
    expect(src).toContain('scope: "project_only"');
    expect(src).toContain("projectNameById.has(t.project_id)");
    expect(src).toContain("upcomingProjectDeliverables");
    expect(src).toContain("ErrorState");
    expect(src).toContain("PROJECT_TYPE_LABELS");
    expect(src).toContain("PROJECT_VISIBILITY_LABELS");
    expect(src).toContain("STATUS_LABELS");
    expect(src).not.toContain("STATUS_FILTERS");
    expect(src).not.toContain("Abrir Kanban & Tarefas");
    expect(src).not.toContain("Automações de Fluxo");
    expect(src).not.toContain('t.status !== "cancelled"');
    expect(src).not.toContain("limit: 1000 } as any");
  });

  it("garante que workspace.projetos.$projectId.tsx busca apenas project_id e suporta criar, vincular e desvincular", () => {
    const src = readRepo("src/routes/workspace.projetos.$projectId.tsx");
    expect(src).toContain('scope: "project_only"');
    expect(src).toContain("project_id: projectId");
    expect(src).toContain("createProjectTask");
    expect(src).toContain("linkTaskToProject");
    expect(src).toContain("Desvincular");
    expect(src).toContain("ErrorState");
    expect(src).toContain("STATUS_LABELS");
    expect(src).not.toContain("limit: 500 } as any");
  });

  it("garante que contextual-metrics.functions.ts isola module='projetos' para tarefas com project_id", () => {
    const src = readRepo("src/services/contextual-metrics.functions.ts");
    const idx = src.indexOf('if (data.module === "projetos")');
    expect(idx).toBeGreaterThan(-1);
    const endIdx = src.indexOf("// ── PEDIDOS", idx);
    const slice = src.slice(idx, endIdx > idx ? endIdx : idx + 6000);
    expect(slice).toContain('.not("project_id", "is", null)');
    expect(slice).toContain("groupIntoSeries(linkedTasks,");
    expect(slice).not.toContain("groupIntoSeries(tasks,");
  });

  it("garante que task-projects-and-inbox.functions.ts sincroniza membros, expõe linkTaskToProject/createProjectTask e não engole erros", () => {
    const src = readRepo("src/services/task-projects-and-inbox.functions.ts");
    expect(src).toContain("syncProjectMemberIds");
    expect(src).toContain("export const linkTaskToProject");
    expect(src).toContain("export const createProjectTask");
    expect(src).toContain("project_type: ProjectTypeSchema");
    expect(src).toContain("visibility: ProjectVisibilitySchema");
    expect(src).toContain("budget_cents");
    expect(src).toContain("Erro ao listar membros do projeto:");
    expect(src).toContain("Erro ao listar orçamento do projeto:");
    expect(src).toContain("Erro ao listar mensagens do projeto:");
  });

  it("garante filtro de vínculo (standalone/with_project) em workspace.tarefas.tsx", () => {
    const src = readRepo("src/routes/workspace.tarefas.tsx");
    expect(src).toContain("projectLinkFilter");
    expect(src).toContain("Sem projeto (avulsas)");
    expect(src).toContain("Vinculadas a projeto");
  });

  it("garante RLS FORCE, REVOKE anon, FK linked_task_id e trigger multi-tenant na migration SQL", () => {
    const sql = readRepo(
      "supabase/migrations/20271223010000_workspace_projects_strict_isolation_and_integrity.sql",
    );
    expect(sql).toContain("FORCE ROW LEVEL SECURITY");
    expect(sql).toContain("REVOKE ALL ON public.workspace_project_members");
    expect(sql).toContain("workspace_project_messages_linked_task_id_fkey");
    expect(sql).toContain("enforce_workspace_project_child_store_match");
    expect(sql).toContain("idx_workspace_tasks_standalone");
    expect(sql).toContain("NOTIFY pgrst, 'reload schema'");
  });
});
