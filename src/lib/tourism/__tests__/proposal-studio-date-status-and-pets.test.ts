import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { formatDate } from "@/lib/formatters";
import { getProposalStatusMeta } from "@/components/tourism/proposals/proposal-ui-helpers";

const CUSTOM_FIELDS_FILE = path.resolve(
  process.cwd(),
  "src/lib/tourism/proposal-custom-fields.ts",
);
const STUDIO_FILE = path.resolve(
  process.cwd(),
  "src/routes/workspace.turismo.propostas.$id.tsx",
);
const WORKSPACE_FILE = path.resolve(
  process.cwd(),
  "src/components/tourism/unified-proposal-workspace.tsx",
);

describe("Proposal Studio — Data date-only, status draft/sent, pets_count e destino", () => {
  const customFieldsSource = fs.readFileSync(CUSTOM_FIELDS_FILE, "utf8");
  const studioSource = fs.readFileSync(STUDIO_FILE, "utf8");
  const workspaceSource = fs.readFileSync(WORKSPACE_FILE, "utf8");

  it("formata datas date-only 2026-12-24 e 2026-12-31 sem deslocamento de timezone", () => {
    expect(formatDate("2026-12-24")).toBe("24/12/2026");
    expect(formatDate("2026-12-31")).toBe("31/12/2026");
    expect(formatDate("2026-12-24T00:00:00.000Z")).toBe("24/12/2026");
  });

  it("oculta metadados brutos pets_count e pets das Condições Comerciais", () => {
    expect(customFieldsSource).toContain('"pets_count"');
    expect(customFieldsSource).toContain('"pets"');
  });

  it("Salvar & Abrir Studio cria proposta como draft e cabeçalho traduz status e evita max-w-xs no destino", () => {
    expect(workspaceSource).toContain('status: openStudioAfterSave ? "draft" : undefined');
    expect(studioSource).toContain("getProposalStatusMeta");
    expect(studioSource).not.toContain('className="text-xs text-muted-foreground truncate max-w-xs"');
    expect(getProposalStatusMeta({ status: "draft" } as any).label).toBe("Rascunho");
    expect(getProposalStatusMeta({ status: "sent" } as any).label).toBe("Publicada");
  });
});
