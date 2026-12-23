import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { AI_SKILLS_REGISTRY } from "@/registries/ai-skills-registry";
import { MCP_TOOL_REGISTRY } from "@/registries/mcp-tool-registry";
import { computeNextRunFromCron } from "../ai-scheduled-tasks.functions";

describe("Wave 2 Regressions — Zero-Fake Copilot, Skills↔MCP 1:1, Cron Parser & Real Delivery Tool", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("2.4: 100% of defaultTools in AI_SKILLS_REGISTRY exist verbatim in MCP_TOOL_REGISTRY", () => {
    const missing: string[] = [];
    for (const [slug, skill] of Object.entries(AI_SKILLS_REGISTRY)) {
      for (const toolName of skill.defaultTools) {
        if (!MCP_TOOL_REGISTRY[toolName]) {
          missing.push(`${slug} -> ${toolName}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("2.6: computeNextRunFromCron evaluates day-of-week, day-of-month, intervals, and rejects invalid cron", () => {
    // 2026-12-21 is a Monday (UTC dow=1) at 10:00Z -> '0 9 * * 1' must jump to next Monday 2026-12-28T09:00:00.000Z
    const baseMon10 = new Date("2026-12-21T10:00:00.000Z");
    const nextMonday = computeNextRunFromCron("0 9 * * 1", baseMon10);
    expect(nextMonday).toBe("2026-12-28T09:00:00.000Z");

    // Step minutes: '*/15 * * * *' from 10:02Z -> 10:15Z
    const next15 = computeNextRunFromCron("*/15 * * * *", new Date("2026-12-21T10:02:00.000Z"));
    expect(next15).toBe("2026-12-21T10:15:00.000Z");

    // Monthly 1st day at 08:00Z: '0 8 1 * *' from Dec 21 -> Jan 1 2027
    const nextMonth1st = computeNextRunFromCron("0 8 1 * *", baseMon10);
    expect(nextMonth1st).toBe("2027-01-01T08:00:00.000Z");

    // Invalid cron throws explicitly
    expect(() => computeNextRunFromCron("invalid cron")).toThrow(/Expressão cron inválida/);
  });

  it("2.5: check_delivery_coverage queries ViaCEP + store DB without hardcoded fixed prices", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            cep: "89900-000",
            localidade: "São Miguel do Oeste",
            uf: "SC",
            bairro: "Centro",
            logradouro: "Rua Waldemar Rangrab",
          }),
          { status: 200 },
        ),
      ),
    );

    const mockSupabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: {
                  id: "00000000-0000-0000-0000-000000000001",
                  name: "Loja Teste SMO",
                  city: "São Miguel do Oeste",
                  state: "SC",
                  settings: {
                    delivery_enabled: true,
                    delivery_fee_cents: 800,
                  },
                },
                error: null,
              }),
          }),
        }),
      }),
    };

    const res = await MCP_TOOL_REGISTRY.check_delivery_coverage.handler(
      { supabase: mockSupabase as any, storeId: "00000000-0000-0000-0000-000000000001", identity: { id: "u1", role: "admin" } },
      { cep: "89900000", storeId: "00000000-0000-0000-0000-000000000001" },
    );

    expect(res.eligible).toBe(true);
    expect(res.source).toBe("viacep_and_store_db");
    expect(res.destination.city).toBe("São Miguel do Oeste");
    expect(res.options[0].configuredFeeBrl).toBe(8);
    expect(JSON.stringify(res)).not.toContain("12.9");
    expect(JSON.stringify(res)).not.toContain("38.9");
  });

  it("2.3: autonomous-copilot-orchestrator has zero hardcoded fake tokensUsed/durationMs/tokensSaved", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/autonomous-copilot-orchestrator.ts"),
      "utf8",
    );
    expect(src).not.toMatch(/tokensUsed:\s*(10|15|18|24|30|45)\b/);
    expect(src).not.toMatch(/tokensSaved:\s*4500\b/);
    expect(src).not.toMatch(/durationMs:\s*(45|60)\b/);
  });

  it("2.1: copilot-react-orchestrator does not return fake Python ready boilerplate as success", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/copilot-react-orchestrator.ts"),
      "utf8",
    );
    expect(src).not.toContain('Ambiente Python Waesy Sandbox pronto.');
    expect(src).toContain("degradedFallback");
  });
});
