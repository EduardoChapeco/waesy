import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const WORKSPACE_FILE = path.resolve(
  process.cwd(),
  "src/components/tourism/unified-proposal-workspace.tsx",
);
const BFF_FILE = path.resolve(
  process.cwd(),
  "src/services/travel-proposal.functions.ts",
);
const MIGRATION_FILE = path.resolve(
  process.cwd(),
  "supabase/migrations/20270702000100_travel_proposals_complete_schema_and_cache_reload.sql",
);

describe("UnifiedProposalWorkspace — Responsividade sem Zona Morta & Schema Cache", () => {
  const workspaceSource = fs.readFileSync(WORKSPACE_FILE, "utf8");
  const bffSource = fs.readFileSync(BFF_FILE, "utf8");
  const migrationSource = fs.readFileSync(MIGRATION_FILE, "utf8");

  it("pareia dock lateral (hidden xl:flex) com rodape de salvamento (xl:hidden) eliminando zona morta 1024px-1279px", () => {
    expect(workspaceSource).toContain("hidden xl:flex xl:col-span-4 min-w-0");
    expect(workspaceSource).toContain("justify-end xl:hidden");
    expect(workspaceSource).not.toContain("justify-end lg:hidden");
  });

  it("garante folga lateral pr-16 e flex-wrap no SheetHeader para impedir colisao com o botao Fechar (X)", () => {
    expect(workspaceSource).toContain("pr-16 sm:pr-16 border-b border-border/40 shrink-0");
    expect(workspaceSource).toContain("flex flex-wrap items-center justify-between gap-3");
  });

  it("expoe Criar pagina web, Salvar & WhatsApp, Salvar & Abrir Studio e effectiveGrandTotalCents no rodape < xl", () => {
    const footerStart = workspaceSource.indexOf("<SheetFooter");
    const footerEnd = workspaceSource.indexOf("</SheetFooter>", footerStart);
    expect(footerStart).toBeGreaterThan(-1);
    expect(footerEnd).toBeGreaterThan(footerStart);
    const footerBlock = workspaceSource.slice(footerStart, footerEnd);

    expect(footerBlock).toContain("formatMoney(effectiveGrandTotalCents)");
    expect(footerBlock).not.toContain("formatMoney(calculation.grandTotalCents)");
    expect(footerBlock).toContain("Criar página web");
    expect(footerBlock).toContain("Salvar & WhatsApp");
    expect(footerBlock).toContain("Salvar & Abrir Studio");
    expect(footerBlock).toContain("sm:justify-between sm:space-x-0");
  });

  it("protege createTravelProposal e updateTravelProposal com maxRetries: 32 e preserve completo", () => {
    expect(bffSource).toContain("function buildTravelProposalSchemaPreserveMap()");
    expect(bffSource).toContain("maxRetries: 32");
    expect(bffSource).toContain("preserve: buildTravelProposalSchemaPreserveMap()");
    expect(bffSource).toContain("if (input.captured_map_url) {");
  });

  it("garante migration idempotente com captured_map_url, map_image_url, cruises e reload do PostgREST", () => {
    expect(migrationSource).toContain("ADD COLUMN IF NOT EXISTS captured_map_url text");
    expect(migrationSource).toContain("ADD COLUMN IF NOT EXISTS map_image_url text");
    expect(migrationSource).toContain("ADD COLUMN IF NOT EXISTS cruises jsonb");
    expect(migrationSource).toContain("NOTIFY pgrst, 'reload schema';");
  });

  it("remove badges de concorrentes (PassHub/Infotravel), termos técnicos OCR na UI e usa HorizontalScrollStrip", () => {
    expect(workspaceSource).not.toContain("Padrão PassHub / Infotravel");
    expect(workspaceSource).not.toContain("Cotador Ao Vivo PassHub");
    expect(workspaceSource).not.toContain("Documento OCR Processado");
    expect(workspaceSource).not.toContain("Importar OCR");
    expect(workspaceSource).toContain("HorizontalScrollStrip");
    expect(workspaceSource).toContain("min-w-0 min-h-0 h-full overflow-y-auto scrollbar-waesy");
  });

  it("unifica hospedagem, quartos e pets na Etapa 3 e propaga pets para o criador de propostas", () => {
    expect(workspaceSource).toContain("3. Hospedagem & Quartos");
    expect(workspaceSource).toContain("4. Inclusões & Serviços");
    expect(workspaceSource).toContain("TravelPetsEditor");
    expect(workspaceSource).toContain("pets: proposalPets.length > 0 ? proposalPets : undefined");
  });
});
