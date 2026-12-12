import { describe, it, expect, vi } from "vitest";
import { execFileSync } from "node:child_process";
import {
  createE2EServerFnShim,
  getWorkerBundleStats,
  listRepoFiles,
  readRepoFile,
  repoFileExists,
} from "../helpers/e2e-harness";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: createE2EServerFnShim,
}));

describe("Tier 1 — F15: R2 Runtime Classification & Reversible Disposition", () => {
  it("mcp-tool-registry exposes active runtime tools across modules and lookup helpers", async () => {
    const mcp = await import("@/registries/mcp-tool-registry");
    const tools = mcp.getAllMcpTools();
    expect(Array.isArray(tools)).toBe(true);
    expect(tools.length).toBeGreaterThanOrEqual(10);
    const catalogTool = mcp.getMcpToolByName("search_catalog_products");
    expect(catalogTool).toBeDefined();
    expect(catalogTool?.module).toBe("catalog");
  });

  it("ai-skills-registry and ai-squads-registry expose typed runtime skills and squad assembly", async () => {
    const skillsMod = await import("@/registries/ai-skills-registry");
    const squadsMod = await import("@/registries/ai-squads-registry");

    expect(Object.keys(skillsMod.AI_SKILLS_REGISTRY).length).toBeGreaterThan(0);
    const skills = skillsMod.listAiSkills();
    expect(skills.length).toBeGreaterThan(0);
    expect(skillsMod.getAiSkill(skills[0].slug)).toBeDefined();

    expect(Array.isArray(squadsMod.CANONICAL_AI_SQUADS)).toBe(true);
    expect(squadsMod.CANONICAL_AI_SQUADS.length).toBeGreaterThan(0);
    const assembled = squadsMod.assembleSquadForIntent("turismo viagem pacote");
    expect(assembled).toBeDefined();
  });

  it("permission-registry, integration-registry, and product-field-registry resolve runtime contracts cleanly", async () => {
    const perms = await import("@/registries/permission-registry");
    const integrations = await import("@/registries/integration-registry");
    const fields = await import("@/registries/product-field-registry");

    expect(perms.hasPermission("owner", "manage", "settings")).toBe(true);
    expect(perms.hasPermission("customer", "manage", "settings")).toBe(false);
    expect(integrations.listAllIntegrations().length).toBeGreaterThan(0);
    expect(integrations.getIntegrationById("payment.mercadopago")).toBeDefined();
    expect(Object.keys(fields.ProductFieldRegistry).length).toBeGreaterThan(0);
    const varejoFields = fields.getFieldsForNiche("varejo");
    expect(varejoFields.mandatory.length + varejoFields.optional.length).toBeGreaterThan(0);
  });

  it(".audit/dead-code-allowlist.json satisfies schema with non-empty rationale per entry and existing detector script", () => {
    expect(repoFileExists(".audit/dead-code-allowlist.json")).toBe(true);
    expect(repoFileExists("scripts/dead-code-detector.mjs")).toBe(true);

    const allowlist = JSON.parse(readRepoFile(".audit/dead-code-allowlist.json"));
    expect(typeof allowlist.version).toBe("number");
    expect(typeof allowlist.policy).toBe("string");
    expect(allowlist.entries && typeof allowlist.entries).toBe("object");

    const entries = Object.entries(allowlist.entries as Record<string, string>);
    expect(entries.length).toBeGreaterThan(0);
    for (const [filePath, reason] of entries) {
      expect(filePath.startsWith("src/")).toBe(true);
      expect(typeof reason).toBe("string");
      expect(reason.trim().length).toBeGreaterThanOrEqual(5);
    }

    const detectorSrc = readRepoFile("scripts/dead-code-detector.mjs");
    expect(detectorSrc).toContain("export function auditDeadCode");
  });

  it("R2 non-destructive disposition: pending 202707* migrations contain zero DROP TABLE or DROP FUNCTION statements", () => {
    const migrations = listRepoFiles("supabase/migrations", (f) => /^202707.*\.sql$/.test(f));
    expect(migrations.length).toBeGreaterThanOrEqual(2);
    for (const mig of migrations) {
      const sql = readRepoFile(mig);
      expect(sql).not.toMatch(/\bDROP\s+TABLE\b/i);
      expect(sql).not.toMatch(/\bDROP\s+FUNCTION\b/i);
    }
  });
});

describe("Tier 1 — F16: Local Boundary & Full Canonical Gate Verification", () => {
  it("design-lint pure API (loadConfig, lintSource, aggregateViolations, evaluateRatchet) detects DL-01/DL-02/DL-04/DL-14/DL-15 without mutating repo files", async () => {
    const designLint = await import("../../../../scripts/design-lint.mjs");
    const config = designLint.loadConfig(".designlintrc.json");

    const violations = designLint.lintSource(
      `
      export function BadCard() {
        return (
          <div className="rounded-lg border bg-card">
            <div className="rounded-lg border bg-card">
              <button className="h-8 text-[#ff0000] !p-2">Click</button>
            </div>
          </div>
        );
      }
      `,
      "src/components/bad-card-sample.tsx",
      config,
    );

    const rules = new Set(violations.map((v: any) => v.rule));
    expect(rules.has("DL-01")).toBe(true);
    expect(rules.has("DL-02")).toBe(true);
    expect(rules.has("DL-04")).toBe(true);
    expect(rules.has("DL-14")).toBe(true);
    expect(rules.has("DL-15")).toBe(true);

    const agg = designLint.aggregateViolations(violations, 1);
    expect(agg.totalViolations).toBeGreaterThanOrEqual(5);
    const baseline = JSON.parse(readRepoFile("design-lint.baseline.json"));
    const ratchet = designLint.evaluateRatchet(agg, baseline);
    expect(typeof ratchet.passed).toBe("boolean");
  });

  it("check-schema-consolidation.mjs passes with zero duplicate migration versions", () => {
    const out = execFileSync(process.execPath, ["scripts/check-schema-consolidation.mjs"], {
      encoding: "utf8",
    });
    expect(out).toContain("[schema] migration version uniqueness: OK");
  });

  it("check-bff-table-contracts.mjs passes with zero missing BFF table declarations", () => {
    const out = execFileSync(process.execPath, ["scripts/check-bff-table-contracts.mjs"], {
      encoding: "utf8",
    });
    expect(out).toContain("APROVADO");
  }, 90_000);

  it("check-duplication.mjs passes canonical owner verification cleanly", () => {
    const out = execFileSync(process.execPath, ["scripts/check-duplication.mjs"], {
      encoding: "utf8",
    });
    expect(out).toContain("APROVADO");
  }, 90_000);

  it("package.json declares all required canonical gates and local workspace respects local delivery boundary", () => {
    const pkg = JSON.parse(readRepoFile("package.json"));
    const requiredGates = [
      "typecheck",
      "test",
      "build",
      "lint:design",
      "check:canonical",
      "check:bff",
      "check:schema",
      "check:duplication",
      "check:deadcode",
      "audit:all",
    ];
    for (const gate of requiredGates) {
      expect(typeof pkg.scripts[gate]).toBe("string");
    }

    const bundleStats = getWorkerBundleStats();
    expect(bundleStats.exists).toBe(true);

    const gitStatus = execFileSync("git", ["status", "--short"], { encoding: "utf8" });
    expect(gitStatus).not.toMatch(/^[MADRCU]\s+tests\/e2e\/consolidation-suite\//m);
  });
});
