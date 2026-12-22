import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { MCP_TOOL_REGISTRY } from "@/registries/mcp-tool-registry";
import { AI_SKILLS_REGISTRY } from "@/registries/ai-skills-registry";
import { runPlatformQualityBenchmark } from "../ai-quality-benchmark.functions";

describe("Waves 4 & 5 Regressions — Real Builder AI Squad, Omni-Builder MCP, MatchTime LLM & Zero-Fake Benchmark", () => {
  it("4.1 & 4.7: BuilderWixStudioPanels calls server orchestrateAiBuilderSquadFn (no fake client if/else) and 4 Omni-Builder MCP tools exist", () => {
    const panelSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/admin/builder/BuilderWaesyStudioPanels.tsx"),
      "utf8",
    );
    expect(panelSrc).toContain("orchestrateAiBuilderSquadFn");
    expect(panelSrc).not.toContain("generateSectionBlockWithAi(");

    for (const toolName of [
      "omnibuilder_list_documents",
      "omnibuilder_inspect_document",
      "omnibuilder_generate_page_draft",
      "omnibuilder_patch_block",
    ]) {
      expect(MCP_TOOL_REGISTRY[toolName], `Missing builder MCP tool ${toolName}`).toBeDefined();
      expect(MCP_TOOL_REGISTRY[toolName].tier).toBe("store_staff");
    }
    expect(AI_SKILLS_REGISTRY.omnibuilder_site_designer.defaultTools).toContain("omnibuilder_patch_block");
  });

  it("4.3 (W8-C01): publishBuilderVersion saves nodes BEFORE archiving old published version and checks archiveError/delError", () => {
    const builderSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/builder.functions.ts"),
      "utf8",
    );
    const fnIdx = builderSrc.indexOf("export const publishBuilderVersion");
    const slice = builderSrc.slice(fnIdx, fnIdx + 4200);
    const saveIdx = slice.indexOf("save_builder_nodes_atomic");
    const archiveIdx = slice.indexOf("archiveError");
    expect(saveIdx).toBeGreaterThan(-1);
    expect(archiveIdx).toBeGreaterThan(saveIdx);
    expect(slice).toContain("if (delError)");
    expect(slice).toContain("if (archiveError)");
  });

  it("5.1: generateMatchDeckAiBatchFn calls executeUnifiedAiCall and eliminates hardcoded NICHE_TRADE_OFF_SEEDS", () => {
    const matchSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/match-engine.functions.ts"),
      "utf8",
    );
    expect(matchSrc).not.toContain("NICHE_TRADE_OFF_SEEDS");
    expect(matchSrc).toContain("executeUnifiedAiCall");
    expect(matchSrc).toContain("GeneratedMatchCardsSchema");
  });

  it("5.2: parseTourismQuotePromptFn uses real LLM extraction with explicit extractionSource marker", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/tourism-quote-copilot.functions.ts"),
      "utf8",
    );
    expect(src).toContain("executeUnifiedAiCall");
    expect(src).toContain('extractionSource: "llm"');
    expect(src).toContain('extractionSource: "deterministic_fallback"');
  });

  it("5.4: runPlatformQualityBenchmark refuses synthetic self-grading when customOutputs are absent and dashboard removes hardcoded 99.2/4.95", async () => {
    const report = await runPlatformQualityBenchmark();
    expect(report.passedCount).toBe(0);
    expect(report.overallScore).toBe(0);

    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/ai-quality-benchmark.functions.ts"),
      "utf8",
    );
    expect(src).not.toContain("passRatePct: 99.2");
    expect(src).not.toContain("humanAcceptanceRatePct: 98.7");
    expect(src).not.toContain("fidelidade_ao_dado_interno: 4.95");
  });
});
